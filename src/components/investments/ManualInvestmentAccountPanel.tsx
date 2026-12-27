import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import {
  ArrowDownLeft,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  WifiOff,
} from 'lucide-react-native';
import { Text } from '@/components/Typography';
import {
  Badge,
  BottomSheet,
  Button,
  Card,
  ConfirmDialog,
  Divider,
  EmptyState,
  InputField,
  SegmentedControl,
} from '@/components/ui';
import { ScrubLineChart } from '@/components/charts';
import { EMPTY_BINANCE_SNAPSHOT } from '@/db/investmentsDb';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { CoinLogo } from './CoinLogo';
import {
  ASSET_CLASS_META,
  computePortfolioSummary,
  type ValuedManualInvestment,
} from '@/services/investments/portfolioEngine';
import { useFinanceStore } from '@/store/useFinanceStore';
import { useInvestmentStore } from '@/store/useInvestmentStore';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import type { Account } from '@/types/domain';
import type {
  CreateManualInvestmentInput,
  InvestmentAssetClass,
  ManualInvestment,
} from '@/types/investments';
import { haptics } from '@/utils/haptics';
import { formatMoney, minorToMajorNumber, parseAmountToMinor, resolveExchangeRate } from '@/utils/money';
import { CoinDetailSheet } from './CoinDetailSheet';
import { CoinSparkline } from './CoinSparkline';
import { ManualInvestmentSheet } from './ManualInvestmentSheet';
import { SellInvestmentSheet } from './SellInvestmentSheet';
import { WatchlistTab } from './WatchlistTab';
import {
  formatCryptoQuantity,
  formatExactCurrencyAmount,
  formatRelativeSyncTime,
  formatSignedPct,
  formatUsdPrice,
} from './formatters';

type ManualSubTab = 'holdings' | 'watchlist';

const PAGER_SPRING = { damping: 28, stiffness: 280, mass: 0.85, overshootClamping: true };

const SUB_TABS: readonly { value: ManualSubTab; label: string }[] = [
  { value: 'holdings', label: 'Holdings' },
  { value: 'watchlist', label: 'Watchlist' },
];

export interface ManualInvestmentAccountPanelProps {
  account: Account;
  masked: boolean;
  /** Increment to open Buy/Add sheet from the hero circular action button */
  buyActionSignal: number;
  /** Increment to open Sell picker/sheet from the hero circular action button */
  sellActionSignal: number;
}

export function ManualInvestmentAccountPanel({
  account,
  masked,
  buyActionSignal,
  sellActionSignal,
}: ManualInvestmentAccountPanelProps) {
  const { colors, reducedMotion } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const isOnline = useOnlineStatus();

  const accounts = useFinanceStore((s) => s.accounts);
  const exchangeRates = useFinanceStore((s) => s.exchangeRates);

  const isHydrated = useInvestmentStore((s) => s.isHydrated);
  const isRefreshingQuotes = useInvestmentStore((s) => s.isRefreshingQuotes);
  const lastQuoteError = useInvestmentStore((s) => s.lastQuoteError);
  const investments = useInvestmentStore((s) => s.investments);
  const snapshots = useInvestmentStore((s) => s.snapshots);
  const watchlist = useInvestmentStore((s) => s.watchlist);
  const quotes = useInvestmentStore((s) => s.quotes);

  const hydrate = useInvestmentStore((s) => s.hydrate);
  const refreshQuotes = useInvestmentStore((s) => s.refreshQuotes);
  const addToWatchlist = useInvestmentStore((s) => s.addToWatchlist);
  const removeFromWatchlist = useInvestmentStore((s) => s.removeFromWatchlist);
  const addManualInvestment = useInvestmentStore((s) => s.addManualInvestment);
  const buyMoreCrypto = useInvestmentStore((s) => s.buyMoreCrypto);
  const updateManualInvestment = useInvestmentStore((s) => s.updateManualInvestment);
  const updateInvestmentValue = useInvestmentStore((s) => s.updateInvestmentValue);
  const sellManualInvestment = useInvestmentStore((s) => s.sellManualInvestment);
  const deleteManualInvestment = useInvestmentStore((s) => s.deleteManualInvestment);

  const [subTab, setSubTab] = useState<ManualSubTab>('holdings');
  const [pagerWidth, setPagerWidth] = useState(Math.max(300, windowWidth - SPACING.md * 2));
  const pagerWidthSV = useSharedValue(Math.max(300, windowWidth - SPACING.md * 2));
  const pagerTranslateX = useSharedValue(0);
  const panStartX = useSharedValue(0);

  const selectSubTab = useCallback(
    (next: ManualSubTab) => {
      setSubTab(next);
      const targetX = next === 'holdings' ? 0 : -pagerWidthSV.value;
      if (reducedMotion) {
        pagerTranslateX.set(targetX);
      } else {
        pagerTranslateX.set(withSpring(targetX, PAGER_SPRING));
      }
    },
    [pagerTranslateX, pagerWidthSV, reducedMotion],
  );

  useEffect(() => {
    pagerWidthSV.set(pagerWidth);
    const targetX = subTab === 'holdings' ? 0 : -pagerWidth;
    pagerTranslateX.set(targetX);
  }, [pagerWidth, pagerWidthSV, pagerTranslateX, subTab]);

  const commitSubTabFromSwipe = useCallback((next: ManualSubTab) => {
    haptics.selection();
    setSubTab(next);
  }, []);

  const swipePan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-16, 16])
        .failOffsetY([-12, 12])
        .onStart(() => {
          'worklet';
          cancelAnimation(pagerTranslateX);
          panStartX.set(pagerTranslateX.value);
        })
        .onUpdate((e) => {
          'worklet';
          const w = pagerWidthSV.value;
          const nextX = panStartX.value + e.translationX;
          if (nextX > 0) {
            pagerTranslateX.set(nextX * 0.25);
          } else if (nextX < -w) {
            pagerTranslateX.set(-w + (nextX + w) * 0.25);
          } else {
            pagerTranslateX.set(nextX);
          }
        })
        .onEnd((e) => {
          'worklet';
          const w = pagerWidthSV.value;
          const projected = pagerTranslateX.value + e.velocityX * 0.12;
          const goWatchlist = projected < -w * 0.5;
          const targetX = goWatchlist ? -w : 0;
          if (reducedMotion) {
            pagerTranslateX.set(targetX);
          } else {
            pagerTranslateX.set(withSpring(targetX, PAGER_SPRING));
          }
          scheduleOnRN(commitSubTabFromSwipe, goWatchlist ? 'watchlist' : 'holdings');
        }),
    [commitSubTabFromSwipe, pagerTranslateX, pagerWidthSV, panStartX, reducedMotion],
  );

  const pagerTrackStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: pagerTranslateX.value }],
  }));
  const [classFilter, setClassFilter] = useState<'all' | InvestmentAssetClass>('all');
  const [selectedCoinSymbol, setSelectedCoinSymbol] = useState<string | null>(null);
  const [manualSheetOpen, setManualSheetOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ManualInvestment | null>(null);
  const [buyMoreItem, setBuyMoreItem] = useState<ManualInvestment | null>(null);
  const [prefillSymbol, setPrefillSymbol] = useState<string | null>(null);
  const [sellingItem, setSellingItem] = useState<ManualInvestment | null>(null);
  const [sellPickerOpen, setSellPickerOpen] = useState(false);
  const [quickValueItem, setQuickValueItem] = useState<ManualInvestment | null>(null);
  const [quickValueText, setQuickValueText] = useState('');
  const [quickValueError, setQuickValueError] = useState<string | null>(null);
  const [deletingItem, setDeletingItem] = useState<ManualInvestment | null>(null);
  const [activeHolding, setActiveHolding] = useState<ValuedManualInvestment | null>(null);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (isHydrated && isOnline) {
      void refreshQuotes();
    }
  }, [isHydrated, isOnline, refreshQuotes]);

  // Respond to hero Buy / Sell circular buttons without setState-in-effect
  const [handledBuySignal, setHandledBuySignal] = useState(buyActionSignal);
  if (buyActionSignal !== handledBuySignal) {
    setHandledBuySignal(buyActionSignal);
    if (buyActionSignal > 0) {
      setEditingItem(null);
      setBuyMoreItem(null);
      setPrefillSymbol(null);
      setManualSheetOpen(true);
    }
  }

  const [handledSellSignal, setHandledSellSignal] = useState(sellActionSignal);
  if (sellActionSignal !== handledSellSignal) {
    setHandledSellSignal(sellActionSignal);
    if (sellActionSignal > 0) {
      if (investments.length === 1) {
        setSellingItem(investments[0]);
      } else if (investments.length > 1) {
        setSellPickerOpen(true);
      }
    }
  }

  const cardCurrency = account.currencyCode;

  // Cash / Bank / Debit / Savings accounts eligible to fund a buy or receive sell proceeds
  const cashAccounts = useMemo(
    () =>
      accounts.filter(
        (a) =>
          !a.deletedAt &&
          !a.isArchived &&
          a.id !== account.id &&
          a.type !== 'investment' &&
          a.type !== 'asset' &&
          a.type !== 'loan',
      ),
    [accounts, account.id],
  );

  const summary = useMemo(
    () =>
      computePortfolioSummary({
        investments,
        quotes,
        binance: EMPTY_BINANCE_SNAPSHOT,
        snapshots,
        baseCurrency: cardCurrency,
        exchangeRates,
      }),
    [investments, quotes, snapshots, cardCurrency, exchangeRates],
  );

  const usdToCardMultiplier = useMemo(() => {
    if (cardCurrency.toUpperCase() === 'USD') return 1;
    const rate = resolveExchangeRate('USD', cardCurrency, exchangeRates);
    return rate?.rate && rate.rate > 0 ? rate.rate : 1;
  }, [cardCurrency, exchangeRates]);

  const availableClasses = useMemo(() => {
    const set = new Set<InvestmentAssetClass>();
    for (const entry of summary.valuedManualItems) {
      set.add(entry.item.assetClass);
    }
    return Array.from(set);
  }, [summary.valuedManualItems]);

  const effectiveClassFilter =
    classFilter !== 'all' && !availableClasses.includes(classFilter) ? 'all' : classFilter;

  const filteredManualItems = useMemo(() => {
    if (effectiveClassFilter === 'all') return summary.valuedManualItems;
    return summary.valuedManualItems.filter(
      (entry) => entry.item.assetClass === effectiveClassFilter,
    );
  }, [summary.valuedManualItems, effectiveClassFilter]);

  const selectedHolding = useMemo(() => {
    if (!selectedCoinSymbol) return null;
    const sym = selectedCoinSymbol.toUpperCase();
    return (
      investments.find((i) => i.mode === 'crypto_holding' && i.symbol?.toUpperCase() === sym) ??
      null
    );
  }, [investments, selectedCoinSymbol]);

  const selectedCoinQuote = selectedCoinSymbol
    ? quotes[selectedCoinSymbol.toUpperCase()] ?? null
    : null;
  const selectedCoinStarred = selectedCoinSymbol
    ? watchlist.some((c) => c.symbol.toUpperCase() === selectedCoinSymbol.toUpperCase())
    : false;

  const handleSaveManual = async (input: CreateManualInvestmentInput, editingId?: string) => {
    if (editingId) {
      await updateManualInvestment(editingId, input);
    } else {
      await addManualInvestment(input);
    }
  };

  const handleQuickValueSave = async () => {
    if (!quickValueItem) return;
    const parsed = parseAmountToMinor(quickValueText, quickValueItem.currencyCode);
    if (parsed === null || parsed < 0) {
      setQuickValueError('Enter a valid amount.');
      return;
    }
    await updateInvestmentValue(quickValueItem.id, parsed);
    haptics.success();
    setQuickValueItem(null);
    setQuickValueText('');
    setQuickValueError(null);
  };

  return (
    <View style={styles.stack}>
      {!isOnline ? (
        <View
          style={[
            styles.offlineBanner,
            { backgroundColor: colors.warningSoft, borderColor: colors.warning },
          ]}
        >
          <WifiOff size={16} color={colors.warning} strokeWidth={2.1} />
          <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, flex: 1, lineHeight: 18 }]}>
            You&apos;re offline. Live coin prices and trend charts require an internet connection — showing your saved data.
          </Text>
        </View>
      ) : null}

      {/* Standard SegmentedControl: Holdings | Watchlist */}
      <SegmentedControl
        options={SUB_TABS}
        value={subTab}
        onChange={selectSubTab}
      />

      <GestureDetector gesture={swipePan}>
        <View
          style={{ overflow: 'hidden', width: '100%' }}
          onLayout={(e) => {
            const w = Math.round(e.nativeEvent.layout.width);
            if (w > 0 && w !== pagerWidth) setPagerWidth(w);
          }}
        >
          <Animated.View
            style={[
              { flexDirection: 'row', alignItems: 'flex-start', width: pagerWidth * 2 },
              pagerTrackStyle,
            ]}
          >
            <View style={[styles.stack, { width: pagerWidth }]}>
              {/* Focused Trend Chart Card (KPIs & Allocation live in Overview Analytics) */}
          {summary.hasAnyInvestments ? (
            <Card style={{ gap: SPACING.sm }}>
              <View style={styles.chartHeaderRow}>
                <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                  Portfolio Trend
                </Text>
                <Pressable
                  onPress={() => {
                    haptics.selection();
                    void refreshQuotes();
                  }}
                  disabled={!isOnline || isRefreshingQuotes}
                  accessibilityRole="button"
                  accessibilityLabel="Refresh live prices"
                  style={[
                    styles.refreshBtn,
                    {
                      backgroundColor: colors.surfaceSubtle,
                      borderColor: colors.border,
                      opacity: !isOnline ? 0.45 : 1,
                    },
                  ]}
                >
                  {isRefreshingQuotes ? (
                    <ActivityIndicator size="small" color={colors.accent} />
                  ) : (
                    <RefreshCw size={15} color={colors.textPrimary} />
                  )}
                </Pressable>
              </View>

              {summary.trendPoints.length >= 2 ? (
                <ScrubLineChart
                  data={summary.trendPoints}
                  currencyCode={cardCurrency}
                  hideBalances={masked}
                  height={180}
                  lineColor={colors.accent}
                  revealKey="manual-trend"
                />
              ) : (
                <View style={styles.emptyChartHint}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, textAlign: 'center' }]}>
                    Trend builds across days as prices move and values update.
                  </Text>
                </View>
              )}
            </Card>
          ) : null}

          {/* Holdings Header */}
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
            Your Holdings ({filteredManualItems.length})
          </Text>

          {availableClasses.length > 1 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterTabsRow}
            >
              <Pressable
                onPress={() => {
                  haptics.selection();
                  setClassFilter('all');
                }}
                style={[
                  styles.filterTab,
                  effectiveClassFilter === 'all' && {
                    borderBottomColor: colors.textPrimary,
                    borderBottomWidth: 2,
                  },
                ]}
              >
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    {
                      color: effectiveClassFilter === 'all' ? colors.textPrimary : colors.textTertiary,
                      fontWeight: effectiveClassFilter === 'all' ? '700' : '500',
                    },
                  ]}
                >
                  All ({summary.valuedManualItems.length})
                </Text>
              </Pressable>
              {availableClasses.map((cls) => {
                const selected = effectiveClassFilter === cls;
                return (
                  <Pressable
                    key={cls}
                    onPress={() => {
                      haptics.selection();
                      setClassFilter(cls);
                    }}
                    style={[
                      styles.filterTab,
                      selected && {
                        borderBottomColor: colors.textPrimary,
                        borderBottomWidth: 2,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        TYPOGRAPHY.caption,
                        {
                          color: selected ? colors.textPrimary : colors.textTertiary,
                          fontWeight: selected ? '700' : '500',
                        },
                      ]}
                    >
                      {ASSET_CLASS_META[cls].label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}

          {summary.valuedManualItems.length === 0 ? (
            <Card>
              <EmptyState
                icon="trending-up"
                title="No manual holdings yet"
                description="Add a crypto coin (with your entry price shown on the trend chart) or a forex, stock, or gold platform balance."
                actionLabel="Add First Holding"
                onAction={() => {
                  setEditingItem(null);
                  setBuyMoreItem(null);
                  setPrefillSymbol(null);
                  setManualSheetOpen(true);
                }}
              />
            </Card>
          ) : (
            <Card style={{ paddingVertical: 4, paddingHorizontal: 0 }}>
              <View style={styles.tableHeaderRow}>
                <Text style={[styles.tableHeaderText, { color: colors.textTertiary, flex: 1 }]}>
                  ASSET
                </Text>
                <Text style={[styles.tableHeaderText, { color: colors.textTertiary, width: 66, textAlign: 'center' }]}>
                  TREND
                </Text>
                <Text style={[styles.tableHeaderText, { color: colors.textTertiary, minWidth: 74, textAlign: 'right' }]}>
                  VALUE / P&amp;L
                </Text>
              </View>
              <Divider style={{ marginHorizontal: SPACING.md }} />
              {filteredManualItems.map((entry: ValuedManualInvestment, idx: number) => {
                const { item } = entry;
                const meta = ASSET_CLASS_META[item.assetClass];
                const isCrypto = item.mode === 'crypto_holding' && Boolean(item.symbol);
                const hasItemGain = entry.gainBaseMinor !== null && entry.gainPct !== null;
                const itemUp = (entry.gainBaseMinor ?? 0) >= 0;
                const sharePct =
                  summary.totalUsd > 0 ? (entry.valueUsd / summary.totalUsd) * 100 : 0;
                const displayPct = hasItemGain ? entry.gainPct : entry.change24hPct;
                const pctUp = hasItemGain ? itemUp : (entry.change24hPct ?? 0) >= 0;
                const sparkPct = entry.change24hPct ?? entry.gainPct;
                const isStable = Math.abs(sparkPct ?? 0) < 0.06;
                const sparkColor = isStable
                  ? colors.textTertiary
                  : (sparkPct ?? 0) >= 0
                    ? colors.income
                    : colors.expense;

                return (
                  <React.Fragment key={item.id}>
                    <Pressable
                      onPress={() => {
                        haptics.selection();
                        if (isCrypto && item.symbol) {
                          setSelectedCoinSymbol(item.symbol);
                        } else {
                          setActiveHolding(entry);
                        }
                      }}
                      onLongPress={() => {
                        haptics.medium();
                        setActiveHolding(entry);
                      }}
                      style={({ pressed }) => [
                        styles.holdingRow,
                        pressed && { backgroundColor: colors.surfacePressed },
                      ]}
                    >
                      {isCrypto ? (
                        <CoinLogo symbol={item.symbol!} size={38} />
                      ) : (
                        <View style={[styles.coinAvatar, { backgroundColor: meta.color }]}>
                          <Text style={styles.coinAvatarText}>
                            {meta.label.slice(0, 2).toUpperCase()}
                          </Text>
                        </View>
                      )}

                      <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
                        <View style={styles.holdingTitleRow}>
                          <Text
                            style={[
                              TYPOGRAPHY.bodyMedium,
                              { color: colors.textPrimary, fontWeight: '600', flexShrink: 1 },
                            ]}
                            numberOfLines={1}
                          >
                            {item.name}
                          </Text>
                          <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}>
                            {sharePct >= 0.1 ? `${sharePct.toFixed(1)}%` : '<0.1%'}
                          </Text>
                        </View>
                        <Text
                          style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textSecondary }]}
                          numberOfLines={1}
                        >
                          {isCrypto && item.quantity != null
                            ? `${masked ? '••••' : formatCryptoQuantity(item.quantity)} ${
                                item.symbol
                              }${
                                item.avgBuyPriceUsd
                                  ? ` · Entry ${formatUsdPrice(item.avgBuyPriceUsd)}`
                                  : entry.livePriceUsd
                                    ? ` · ${formatUsdPrice(entry.livePriceUsd)}`
                                    : ''
                              }`
                            : `${item.platform} · ${meta.label}`}
                        </Text>
                      </View>

                      {isCrypto && item.symbol ? (
                        <View style={styles.sparklineWrap} pointerEvents="none">
                          <CoinSparkline
                            asset={item.symbol}
                            change24hPct={sparkPct}
                            quote={quotes[item.symbol.toUpperCase()]}
                            color={sparkColor}
                          />
                        </View>
                      ) : null}

                      <View style={{ alignItems: 'flex-end', gap: 2, minWidth: 74 }}>
                        <Text style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.textPrimary }]}>
                          {isCrypto
                            ? formatExactCurrencyAmount(
                                entry.valueUsd * usdToCardMultiplier,
                                cardCurrency,
                                { masked },
                              )
                            : formatMoney(entry.valueBaseMinor, cardCurrency, { masked })}
                        </Text>
                        {displayPct !== null ? (
                          <Text
                            style={[
                              TYPOGRAPHY.caption,
                              TABULAR_NUMS,
                              { color: pctUp ? colors.income : colors.expense, fontWeight: '600' },
                            ]}
                          >
                            {formatSignedPct(displayPct)}
                          </Text>
                        ) : null}
                      </View>
                    </Pressable>
                    {idx < filteredManualItems.length - 1 ? (
                      <Divider style={{ marginHorizontal: SPACING.md }} />
                    ) : null}
                  </React.Fragment>
                );
              })}
            </Card>
          )}
            </View>

            <View style={{ width: pagerWidth }}>
              <WatchlistTab
                watchlist={watchlist}
                quotes={quotes}
                isOnline={isOnline}
                isRefreshing={isRefreshingQuotes}
                lastError={lastQuoteError}
                onRefresh={() => void refreshQuotes()}
                onSelectCoin={(sym) => setSelectedCoinSymbol(sym)}
                onAddCoin={(sym, coinName, pair) => void addToWatchlist(sym, coinName, pair)}
                onRemoveCoin={(sym) => void removeFromWatchlist(sym)}
              />
            </View>
          </Animated.View>
        </View>
      </GestureDetector>

      {/* Coin Detail Sheet with Entry Price line + Buy More / Sell */}
      <CoinDetailSheet
        visible={Boolean(selectedCoinSymbol)}
        symbol={selectedCoinSymbol}
        quote={selectedCoinQuote}
        holding={selectedHolding}
        isStarred={selectedCoinStarred}
        isOnline={isOnline}
        masked={masked}
        onClose={() => setSelectedCoinSymbol(null)}
        onToggleStar={(sym) => {
          if (selectedCoinStarred) void removeFromWatchlist(sym);
          else void addToWatchlist(sym);
        }}
        onAddHolding={(sym) => {
          setSelectedCoinSymbol(null);
          setEditingItem(null);
          setBuyMoreItem(null);
          setPrefillSymbol(sym);
          setManualSheetOpen(true);
        }}
        onBuyMore={(h) => {
          setSelectedCoinSymbol(null);
          setEditingItem(null);
          setPrefillSymbol(null);
          setBuyMoreItem(h);
          setManualSheetOpen(true);
        }}
        onSell={(h) => {
          setSelectedCoinSymbol(null);
          setSellingItem(h);
        }}
      />

      {/* Add / Edit / Buy More Sheet */}
      <ManualInvestmentSheet
        visible={manualSheetOpen}
        editingItem={editingItem}
        buyMoreItem={buyMoreItem}
        initialSymbol={prefillSymbol}
        defaultCurrency={cardCurrency}
        cashAccounts={cashAccounts}
        quotes={quotes}
        onClose={() => {
          setManualSheetOpen(false);
          setEditingItem(null);
          setBuyMoreItem(null);
          setPrefillSymbol(null);
        }}
        onSave={handleSaveManual}
        onBuyMore={async (input) => {
          await buyMoreCrypto(input);
        }}
      />

      {/* Sell Sheet (asks which Cash/Bank card receives proceeds) */}
      <SellInvestmentSheet
        visible={Boolean(sellingItem)}
        item={sellingItem}
        quote={
          sellingItem?.symbol ? quotes[sellingItem.symbol.toUpperCase()] ?? null : null
        }
        cashAccounts={cashAccounts}
        onClose={() => setSellingItem(null)}
        onConfirmSell={async (input) => {
          await sellManualInvestment(input);
        }}
      />

      {/* Choose which holding to sell when tapped from Hero "Sell" button */}
      <BottomSheet
        visible={sellPickerOpen}
        onClose={() => setSellPickerOpen(false)}
        title="Choose Holding to Sell"
        subtitle="Select which position you want to sell (full or partial)"
      >
        <View style={{ gap: SPACING.xs + 2, paddingBottom: SPACING.md }}>
          {investments.map((item) => (
            <Card
              key={item.id}
              onPress={() => {
                haptics.selection();
                setSellPickerOpen(false);
                setSellingItem(item);
              }}
            >
              <View style={styles.pickerRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                    {item.name}
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    {item.mode === 'crypto_holding' && item.quantity != null
                      ? masked
                        ? `•••• ${item.symbol}`
                        : `${formatCryptoQuantity(item.quantity)} ${item.symbol}`
                      : item.platform}
                  </Text>
                </View>
                <Badge label="Sell" tone="accent" />
              </View>
            </Card>
          ))}
        </View>
      </BottomSheet>

      {/* Quick Value Update Sheet */}
      <BottomSheet
        visible={Boolean(quickValueItem)}
        onClose={() => setQuickValueItem(null)}
        title={quickValueItem ? `Update ${quickValueItem.name}` : 'Update Value'}
        subtitle="Logs a new value snapshot to update your portfolio trend line"
        footer={
          <Button
            title="Save New Value"
            fullWidth
            onPress={() => void handleQuickValueSave()}
          />
        }
      >
        <View style={{ gap: SPACING.sm, paddingBottom: SPACING.md }}>
          <InputField
            label={`Current Value (${quickValueItem?.currencyCode ?? cardCurrency})`}
            value={quickValueText}
            onChangeText={setQuickValueText}
            keyboardType="decimal-pad"
            placeholder="0.00"
            autoFocus
            error={quickValueError}
          />
        </View>
      </BottomSheet>

      {/* Holding Action Sheet (tap on non-crypto row or long-press any row) */}
      <BottomSheet
        visible={Boolean(activeHolding)}
        onClose={() => setActiveHolding(null)}
        title={activeHolding?.item.name ?? 'Holding'}
        subtitle={
          activeHolding
            ? activeHolding.item.mode === 'crypto_holding' && activeHolding.item.quantity != null
              ? masked
                ? `•••• ${activeHolding.item.symbol}`
                : `${formatCryptoQuantity(activeHolding.item.quantity)} ${activeHolding.item.symbol}`
              : `${activeHolding.item.platform} · Updated ${formatRelativeSyncTime(activeHolding.item.updatedAt)}`
            : undefined
        }
      >
        {activeHolding ? (
          <View style={{ gap: SPACING.sm, paddingBottom: SPACING.md }}>
            <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
              {activeHolding.item.mode === 'crypto_holding' ? (
                <Button
                  title="Buy More"
                  variant="primary"
                  style={{ flex: 1 }}
                  leftElement={<Plus size={15} color={colors.onAccent} />}
                  onPress={() => {
                    const target = activeHolding.item;
                    setActiveHolding(null);
                    setEditingItem(null);
                    setPrefillSymbol(null);
                    setBuyMoreItem(target);
                    setManualSheetOpen(true);
                  }}
                />
              ) : (
                <Button
                  title="Update Value"
                  variant="primary"
                  style={{ flex: 1 }}
                  leftElement={<RefreshCw size={15} color={colors.onAccent} />}
                  onPress={() => {
                    const target = activeHolding.item;
                    setActiveHolding(null);
                    setQuickValueItem(target);
                    setQuickValueText(
                      target.currentValueMinor > 0
                        ? String(minorToMajorNumber(target.currentValueMinor, target.currencyCode))
                        : '',
                    );
                    setQuickValueError(null);
                  }}
                />
              )}
              <Button
                title="Sell"
                variant="secondary"
                style={{ flex: 1 }}
                leftElement={<ArrowDownLeft size={15} color={colors.textPrimary} />}
                onPress={() => {
                  const target = activeHolding.item;
                  setActiveHolding(null);
                  setSellingItem(target);
                }}
              />
            </View>
            <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
              <Button
                title="Edit"
                variant="secondary"
                style={{ flex: 1 }}
                leftElement={<Pencil size={14} color={colors.textPrimary} />}
                onPress={() => {
                  const target = activeHolding.item;
                  setActiveHolding(null);
                  setBuyMoreItem(null);
                  setPrefillSymbol(null);
                  setEditingItem(target);
                  setManualSheetOpen(true);
                }}
              />
              <Button
                title="Remove"
                variant="secondary"
                style={{ flex: 1 }}
                leftElement={<Trash2 size={14} color={colors.expense} />}
                onPress={() => {
                  const target = activeHolding.item;
                  setActiveHolding(null);
                  setDeletingItem(target);
                }}
              />
            </View>
          </View>
        ) : null}
      </BottomSheet>

      {/* Delete Confirm */}
      <ConfirmDialog
        visible={Boolean(deletingItem)}
        title="Remove Holding?"
        message={
          deletingItem
            ? `Remove "${deletingItem.name}" without recording a cash sale? Use "Sell" instead if you want proceeds deposited to a Cash/Bank card.`
            : ''
        }
        confirmLabel="Remove"
        destructive
        onCancel={() => setDeletingItem(null)}
        onConfirm={() => {
          if (deletingItem) {
            const id = deletingItem.id;
            setDeletingItem(null);
            void deleteManualInvestment(id);
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: SPACING.md,
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  subTabBar: {
    flexDirection: 'row',
    gap: SPACING.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  subTabItem: {
    paddingBottom: SPACING.sm,
  },
  chartHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  refreshBtn: {
    width: 34,
    height: 34,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyChartHint: {
    paddingVertical: SPACING.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterTabsRow: {
    flexDirection: 'row',
    gap: SPACING.md,
    paddingHorizontal: 2,
  },
  filterTab: {
    paddingBottom: 6,
  },
  tableHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
  },
  tableHeaderText: {
    fontSize: 10.5,
    fontWeight: '600',
    letterSpacing: 0.6,
  },
  sparklineWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  allocHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  holdingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 4,
  },
  coinAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coinAvatarText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  holdingTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pctRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
});
