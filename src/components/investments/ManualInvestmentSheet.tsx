import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import {
  ArrowLeftRight,
  Briefcase,
  Check,
  ChevronRight,
  Coins,
  Gem,
  Search,
  TrendingUp,
  X,
  type LucideIcon,
} from 'lucide-react-native';
import { Text, TextInput } from '@/components/Typography';
import {
  AccentSwitch,
  BottomSheet,
  Button,
  CurrencyPickerDialog,
  InputField,
  SwipeTabPager,
} from '@/components/ui';
import { CRYPTO_CATALOG, getCoinDisplayName } from '@/services/investments/cryptoCatalog';
import { CoinLogo } from './CoinLogo';
import {
  ASSET_CLASS_META,
  computeWeightedAveragePrice,
} from '@/services/investments/portfolioEngine';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import type { Account } from '@/types/domain';
import type {
  BuyMoreCryptoInput,
  CoinMarketQuote,
  CreateManualInvestmentInput,
  InvestmentAssetClass,
  ManualInvestment,
  ManualInvestmentMode,
} from '@/types/investments';
import { getCurrencyInfo } from '@/utils/currencies';
import { haptics } from '@/utils/haptics';
import { formatMoney, minorToMajorNumber, parseAmountToMinor } from '@/utils/money';
import { formatCryptoQuantity, formatUsdPrice, parseFlexibleDecimal } from './formatters';

const MODE_OPTIONS: readonly { value: ManualInvestmentMode; label: string }[] = [
  { value: 'crypto_holding', label: 'Crypto Holding' },
  { value: 'platform_balance', label: 'Platform / Forex' },
];

const PLATFORM_CLASSES: readonly InvestmentAssetClass[] = [
  'forex',
  'stocks',
  'commodities',
  'crypto',
  'other',
];

const ASSET_CLASS_ICONS: Record<InvestmentAssetClass, LucideIcon> = {
  forex: ArrowLeftRight,
  stocks: TrendingUp,
  commodities: Gem,
  crypto: Coins,
  other: Briefcase,
};

const ASSET_CLASS_HINTS: Record<InvestmentAssetClass, string> = {
  forex: 'FX brokers, MetaTrader, currency pairs',
  stocks: 'Equities, ETFs, brokerage accounts',
  commodities: 'Gold, silver, precious metals',
  crypto: 'Exchange balances, custodial wallets',
  other: 'Real estate, private equity, bonds',
};

const POPULAR_COINS = CRYPTO_CATALOG.slice(0, 6);

export interface ManualInvestmentSheetProps {
  visible: boolean;
  editingItem: ManualInvestment | null;
  /** When set, opens in "Buy More" mode for an existing crypto holding (weighted average entry) */
  buyMoreItem?: ManualInvestment | null;
  initialSymbol?: string | null;
  defaultCurrency: string;
  cashAccounts: readonly Account[];
  quotes: Record<string, CoinMarketQuote>;
  onClose: () => void;
  onSave: (input: CreateManualInvestmentInput, editingId?: string) => Promise<void>;
  onBuyMore?: (input: BuyMoreCryptoInput) => Promise<void>;
}

export function ManualInvestmentSheet({
  visible,
  editingItem,
  buyMoreItem = null,
  initialSymbol,
  defaultCurrency,
  cashAccounts,
  quotes,
  onClose,
  onSave,
  onBuyMore,
}: ManualInvestmentSheetProps) {
  const { colors } = useTheme();
  const isBuyMore = Boolean(buyMoreItem && buyMoreItem.mode === 'crypto_holding');

  const [mode, setMode] = useState<ManualInvestmentMode>('crypto_holding');
  const [error, setError] = useState<string | null>(null);
  const [symbol, setSymbol] = useState('BTC');
  const [quantityText, setQuantityText] = useState('');
  const [avgBuyText, setAvgBuyText] = useState('');
  const [name, setName] = useState('');
  const [platform, setPlatform] = useState('');
  const [assetClass, setAssetClass] = useState<InvestmentAssetClass>('forex');
  const [currencyCode, setCurrencyCode] = useState(defaultCurrency);
  const [balanceText, setBalanceText] = useState('');
  const [costBasisText, setCostBasisText] = useState('');
  const [notes, setNotes] = useState('');
  const [deductFromCash, setDeductFromCash] = useState(false);
  const [selectedCashAccountId, setSelectedCashAccountId] = useState<string | null>(null);
  const [coinPickerOpen, setCoinPickerOpen] = useState(false);
  const [coinQuery, setCoinQuery] = useState('');
  const [assetClassPickerOpen, setAssetClassPickerOpen] = useState(false);
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const filteredCoins = useMemo(() => {
    const q = coinQuery.trim().toLowerCase();
    if (!q) return null;
    return CRYPTO_CATALOG.filter(
      (c) => c.symbol.toLowerCase().includes(q) || c.name.toLowerCase().includes(q),
    );
  }, [coinQuery]);

  const selectCoin = (nextSymbol: string, nextName?: string) => {
    const upper = nextSymbol.trim().toUpperCase();
    haptics.selection();
    setSymbol(upper);
    if (!name.trim() || CRYPTO_CATALOG.some((k) => k.name === name.trim())) {
      setName(nextName ?? getCoinDisplayName(upper));
    }
    setCoinQuery('');
    setCoinPickerOpen(false);
    setError(null);
  };

  const formSessionKey = `${visible ? '1' : '0'}:${editingItem?.id ?? ''}:${buyMoreItem?.id ?? ''}:${initialSymbol ?? ''}:${defaultCurrency}`;
  const [lastSessionKey, setLastSessionKey] = useState(formSessionKey);
  if (formSessionKey !== lastSessionKey) {
    setLastSessionKey(formSessionKey);
    if (visible) {
      setError(null);
      setDeductFromCash(false);
      setSelectedCashAccountId(cashAccounts[0]?.id ?? null);

      if (buyMoreItem && buyMoreItem.symbol) {
        const sym = buyMoreItem.symbol.toUpperCase();
        const live = quotes[sym]?.priceUsd;
        setMode('crypto_holding');
        setSymbol(sym);
        setName(buyMoreItem.name);
        setPlatform(buyMoreItem.platform);
        setQuantityText('');
        setAvgBuyText(live ? String(Number(live.toFixed(4))) : '');
        setAssetClass('crypto');
        setCurrencyCode('USD');
        setBalanceText('');
        setCostBasisText('');
        setNotes('');
      } else if (editingItem) {
        setMode(editingItem.mode);
        setSymbol(editingItem.symbol ?? 'BTC');
        setQuantityText(editingItem.quantity != null ? String(editingItem.quantity) : '');
        setAvgBuyText(editingItem.avgBuyPriceUsd != null ? String(editingItem.avgBuyPriceUsd) : '');
        setName(editingItem.name);
        setPlatform(editingItem.platform);
        setAssetClass(editingItem.assetClass);
        setCurrencyCode(editingItem.currencyCode);
        setBalanceText(
          editingItem.currentValueMinor > 0
            ? String(minorToMajorNumber(editingItem.currentValueMinor, editingItem.currencyCode))
            : '',
        );
        setCostBasisText(
          editingItem.costBasisMinor != null && editingItem.costBasisMinor > 0
            ? String(minorToMajorNumber(editingItem.costBasisMinor, editingItem.currencyCode))
            : '',
        );
        setNotes(editingItem.notes ?? '');
      } else if (initialSymbol) {
        const sym = initialSymbol.toUpperCase();
        const live = quotes[sym]?.priceUsd;
        setMode('crypto_holding');
        setSymbol(sym);
        setName(getCoinDisplayName(sym));
        setPlatform('Wallet');
        setQuantityText('');
        setAvgBuyText(live ? String(Number(live.toFixed(4))) : '');
        setAssetClass('crypto');
        setCurrencyCode(defaultCurrency);
        setBalanceText('');
        setCostBasisText('');
        setNotes('');
      } else {
        setMode('crypto_holding');
        setSymbol('BTC');
        setQuantityText('');
        setAvgBuyText('');
        setName('');
        setPlatform('');
        setAssetClass('forex');
        setCurrencyCode(defaultCurrency);
        setBalanceText('');
        setCostBasisText('');
        setNotes('');
      }
    }
  }

  const cleanSymbol = symbol.trim().toUpperCase();
  const liveQuote = cleanSymbol ? quotes[cleanSymbol] : undefined;
  const parsedQty = parseFlexibleDecimal(quantityText);
  const parsedPrice = parseFlexibleDecimal(avgBuyText);
  const liveEstimateUsd =
    mode === 'crypto_holding' && liveQuote && Number.isFinite(parsedQty) && parsedQty > 0
      ? parsedQty * liveQuote.priceUsd
      : null;

  const buyMorePreview = useMemo(() => {
    if (!isBuyMore || !buyMoreItem || !Number.isFinite(parsedQty) || parsedQty <= 0) return null;
    const price = Number.isFinite(parsedPrice) && parsedPrice > 0 ? parsedPrice : liveQuote?.priceUsd ?? 0;
    if (price <= 0) return null;
    const nextQty = (buyMoreItem.quantity ?? 0) + parsedQty;
    const nextAvg = computeWeightedAveragePrice(
      buyMoreItem.quantity ?? 0,
      buyMoreItem.avgBuyPriceUsd,
      parsedQty,
      price,
    );
    return { nextQty, nextAvg, spendUsd: parsedQty * price };
  }, [isBuyMore, buyMoreItem, parsedQty, parsedPrice, liveQuote]);

  const handleSubmit = async () => {
    setError(null);

    if (isBuyMore && buyMoreItem && onBuyMore) {
      const qty = parseFlexibleDecimal(quantityText);
      if (!Number.isFinite(qty) || qty <= 0) {
        setError('Enter a valid quantity to buy.');
        return;
      }
      const price = avgBuyText.trim()
        ? parseFlexibleDecimal(avgBuyText)
        : liveQuote?.priceUsd ?? 0;
      if (!Number.isFinite(price) || price <= 0) {
        setError('Enter a valid buy price in USD.');
        return;
      }
      setSaving(true);
      try {
        await onBuyMore({
          investmentId: buyMoreItem.id,
          addedQuantity: qty,
          buyPriceUsd: price,
          deductAccountId: deductFromCash ? selectedCashAccountId : null,
        });
        haptics.success();
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not record purchase.');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (mode === 'crypto_holding') {
      if (!cleanSymbol || !/^[A-Z0-9]{2,12}$/.test(cleanSymbol)) {
        setError('Enter a valid coin symbol (e.g. BTC, ETH, SOL).');
        return;
      }
      const qty = parseFlexibleDecimal(quantityText);
      if (!Number.isFinite(qty) || qty <= 0) {
        setError('Enter a valid coin quantity greater than 0.');
        return;
      }
      const avgBuy = avgBuyText.trim() ? parseFlexibleDecimal(avgBuyText) : null;
      if (avgBuy !== null && (!Number.isFinite(avgBuy) || avgBuy < 0)) {
        setError('Buy price must be a valid positive number.');
        return;
      }

      setSaving(true);
      try {
        await onSave(
          {
            mode: 'crypto_holding',
            name: name.trim() || getCoinDisplayName(cleanSymbol),
            platform: platform.trim() || 'Wallet',
            assetClass: 'crypto',
            symbol: cleanSymbol,
            quantity: qty,
            avgBuyPriceUsd: avgBuy,
            currencyCode: 'USD',
            notes: notes.trim() || null,
            deductAccountId: !editingItem && deductFromCash ? selectedCashAccountId : null,
          },
          editingItem?.id,
        );
        haptics.success();
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not save investment.');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!name.trim()) {
      setError('Enter a name for this investment or platform (e.g. IC Markets Forex).');
      return;
    }
    const currentMinor = parseAmountToMinor(balanceText, currencyCode);
    if (currentMinor === null || currentMinor < 0) {
      setError('Enter a valid current value.');
      return;
    }
    const costMinor = costBasisText.trim()
      ? parseAmountToMinor(costBasisText, currencyCode)
      : null;
    if (costBasisText.trim() && (costMinor === null || costMinor < 0)) {
      setError('Enter a valid invested amount / cost basis.');
      return;
    }

    setSaving(true);
    try {
      await onSave(
        {
          mode: 'platform_balance',
          name: name.trim(),
          platform: platform.trim() || name.trim(),
          assetClass,
          currencyCode,
          currentValueMinor: currentMinor,
          costBasisMinor: costMinor,
          notes: notes.trim() || null,
          deductAccountId: !editingItem && deductFromCash ? selectedCashAccountId : null,
        },
        editingItem?.id,
      );
      haptics.success();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save investment.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={
        isBuyMore
          ? `Buy More ${cleanSymbol}`
          : editingItem
            ? 'Edit Holding'
            : 'Buy / Add Investment'
      }
      subtitle={
        isBuyMore
          ? 'Updates your weighted average entry price on the trend chart'
          : mode === 'crypto_holding'
            ? 'Live-priced automatically with your Entry Price shown on the chart'
            : 'Track forex brokers, stocks, gold, or any manual platform'
      }
      maxHeightPct={0.9}
      footer={
        <Button
          title={
            isBuyMore
              ? `Confirm Buy ${cleanSymbol}`
              : editingItem
                ? 'Save Changes'
                : 'Add to Manual Investments'
          }
          fullWidth
          loading={saving}
          onPress={() => void handleSubmit()}
        />
      }
    >
      <View style={styles.form}>
        {isBuyMore && buyMoreItem ? (
          <>
            <View
              style={[
                styles.summaryBox,
                { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
              ]}
            >
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                Current: {formatCryptoQuantity(buyMoreItem.quantity ?? 0)} {cleanSymbol}
                {buyMoreItem.avgBuyPriceUsd
                  ? ` · Avg Entry ${formatUsdPrice(buyMoreItem.avgBuyPriceUsd)}`
                  : ''}
              </Text>
              {buyMorePreview ? (
                <Text
                  style={[
                    TYPOGRAPHY.callout,
                    TABULAR_NUMS,
                    { color: colors.accent, fontWeight: '700' },
                  ]}
                >
                  New: {formatCryptoQuantity(buyMorePreview.nextQty)} {cleanSymbol} · Avg Entry{' '}
                  {formatUsdPrice(buyMorePreview.nextAvg)}
                </Text>
              ) : null}
            </View>

            <InputField
              label={`Additional ${cleanSymbol} Quantity`}
              value={quantityText}
              onChangeText={setQuantityText}
              keyboardType="decimal-pad"
              placeholder="e.g. 0.15"
              autoFocus
            />

            <InputField
              label="Buy Price in USD"
              value={avgBuyText}
              onChangeText={setAvgBuyText}
              keyboardType="decimal-pad"
              placeholder={liveQuote ? String(liveQuote.priceUsd) : '0.00'}
              helperText={
                buyMorePreview
                  ? `Purchase cost ≈ ${formatUsdPrice(buyMorePreview.spendUsd)}`
                  : liveQuote
                    ? `Current live price: ${formatUsdPrice(liveQuote.priceUsd)}`
                    : undefined
              }
            />
          </>
        ) : editingItem ? (
          mode === 'crypto_holding' ? (
            <View style={styles.paneFields}>
              <View style={{ gap: 6 }}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginLeft: 2 }]}>
                  Coin
                </Text>
                <Pressable
                  onPress={() => {
                    haptics.selection();
                    setCoinPickerOpen(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Select coin, currently ${cleanSymbol}`}
                  style={({ pressed }) => [
                    styles.coinField,
                    {
                      backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <CoinLogo symbol={cleanSymbol || 'BTC'} size={34} />
                  <View style={styles.coinFieldCopy}>
                    <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, fontWeight: '600' }]} numberOfLines={1}>
                      {getCoinDisplayName(cleanSymbol || 'BTC')}
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                      {cleanSymbol || 'Tap to choose'}
                    </Text>
                  </View>
                  <View style={styles.coinFieldRight}>
                    {liveQuote ? (
                      <Text style={[TYPOGRAPHY.callout, TABULAR_NUMS, { color: colors.textSecondary, fontWeight: '600' }]}>
                        {formatUsdPrice(liveQuote.priceUsd)}
                      </Text>
                    ) : null}
                    <ChevronRight size={16} color={colors.textTertiary} strokeWidth={2} />
                  </View>
                </Pressable>
              </View>

              <InputField
                label="Quantity Held"
                value={quantityText}
                onChangeText={setQuantityText}
                keyboardType="decimal-pad"
                placeholder="e.g. 0.25"
                helperText={
                  liveEstimateUsd !== null
                    ? `Live value ≈ ${formatUsdPrice(liveEstimateUsd)} (${formatUsdPrice(
                        liveQuote!.priceUsd,
                      )} / ${cleanSymbol})`
                    : liveQuote
                      ? `Live price: ${formatUsdPrice(liveQuote.priceUsd)}`
                      : 'Live USD value updates automatically when online'
                }
              />

              <InputField
                label="Entry / Buy Price in USD"
                value={avgBuyText}
                onChangeText={setAvgBuyText}
                keyboardType="decimal-pad"
                placeholder={liveQuote ? String(liveQuote.priceUsd) : 'e.g. 64000'}
                helperText="Shown as your Entry reference line on the coin's trend chart"
                rightElement={
                  liveQuote ? (
                    <Pressable
                      onPress={() => {
                        haptics.selection();
                        setAvgBuyText(String(liveQuote.priceUsd));
                      }}
                      hitSlop={6}
                      accessibilityRole="button"
                      accessibilityLabel="Use live price"
                      style={({ pressed }) => [
                        styles.useLiveBtn,
                        {
                          backgroundColor: colors.accentSoft,
                          opacity: pressed ? 0.72 : 1,
                        },
                      ]}
                    >
                      <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]}>
                        Use live
                      </Text>
                    </Pressable>
                  ) : undefined
                }
              />

              <InputField
                label="Platform / Wallet (optional)"
                value={platform}
                onChangeText={setPlatform}
                placeholder="e.g. Ledger, MetaMask, Bybit"
              />
            </View>
          ) : (
            <View style={styles.paneFields}>
              <View style={{ gap: 6 }}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginLeft: 2 }]}>
                  Asset Class
                </Text>
                <Pressable
                  onPress={() => {
                    haptics.selection();
                    setAssetClassPickerOpen(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Select asset class, currently ${ASSET_CLASS_META[assetClass].label}`}
                  style={({ pressed }) => [
                    styles.coinField,
                    {
                      backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.assetClassIconWrap,
                      { backgroundColor: `${ASSET_CLASS_META[assetClass].color}18` },
                    ]}
                  >
                    {React.createElement(ASSET_CLASS_ICONS[assetClass], {
                      size: 17,
                      color: ASSET_CLASS_META[assetClass].color,
                      strokeWidth: 2,
                    })}
                  </View>
                  <View style={styles.coinFieldCopy}>
                    <Text
                      style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, fontWeight: '600' }]}
                      numberOfLines={1}
                    >
                      {ASSET_CLASS_META[assetClass].label}
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]} numberOfLines={1}>
                      {ASSET_CLASS_HINTS[assetClass]}
                    </Text>
                  </View>
                  <ChevronRight size={16} color={colors.textTertiary} strokeWidth={2} />
                </Pressable>
              </View>

              <InputField
                label="Investment / Account Name"
                value={name}
                onChangeText={setName}
                placeholder="e.g. IC Markets Forex, S&P 500 ETF, Gold"
              />

              <InputField
                label="Platform / Broker"
                value={platform}
                onChangeText={setPlatform}
                placeholder="e.g. MetaTrader 5, Interactive Brokers, Exness"
              />

              <View style={{ gap: 6 }}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginLeft: 2 }]}>
                  Currency
                </Text>
                <Pressable
                  onPress={() => {
                    haptics.selection();
                    setCurrencyPickerOpen(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Select currency, currently ${currencyCode}`}
                  style={({ pressed }) => [
                    styles.coinField,
                    {
                      backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.assetClassIconWrap,
                      { backgroundColor: colors.accentSoft },
                    ]}
                  >
                    <Text style={[TYPOGRAPHY.callout, { color: colors.accent, fontWeight: '700' }]}>
                      {getCurrencyInfo(currencyCode).symbol}
                    </Text>
                  </View>
                  <View style={styles.coinFieldCopy}>
                    <Text
                      style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, fontWeight: '600' }]}
                      numberOfLines={1}
                    >
                      {getCurrencyInfo(currencyCode).code}
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]} numberOfLines={1}>
                      {getCurrencyInfo(currencyCode).name}
                    </Text>
                  </View>
                  <ChevronRight size={16} color={colors.textTertiary} strokeWidth={2} />
                </Pressable>
              </View>

              <InputField
                label={`Current Value (${currencyCode})`}
                value={balanceText}
                onChangeText={setBalanceText}
                keyboardType="decimal-pad"
                placeholder="0.00"
              />

              <InputField
                label={`Total Invested / Entry Cost (${currencyCode}, optional)`}
                value={costBasisText}
                onChangeText={setCostBasisText}
                keyboardType="decimal-pad"
                placeholder="0.00"
                helperText="Optional — unlocks gain/loss % tracking"
              />
            </View>
          )
        ) : (
          <SwipeTabPager
            options={MODE_OPTIONS}
            value={mode}
            onChange={(nextMode) => {
              setMode(nextMode);
              setError(null);
            }}
            renderPage={(paneMode) =>
              paneMode === 'crypto_holding' ? (
                <View style={styles.paneFields}>
                  <View style={{ gap: 6 }}>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginLeft: 2 }]}>
                      Coin
                    </Text>
                    <Pressable
                      onPress={() => {
                        haptics.selection();
                        setCoinPickerOpen(true);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Select coin, currently ${cleanSymbol}`}
                      style={({ pressed }) => [
                        styles.coinField,
                        {
                          backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      <CoinLogo symbol={cleanSymbol || 'BTC'} size={34} />
                      <View style={styles.coinFieldCopy}>
                        <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, fontWeight: '600' }]} numberOfLines={1}>
                          {getCoinDisplayName(cleanSymbol || 'BTC')}
                        </Text>
                        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                          {cleanSymbol || 'Tap to choose'}
                        </Text>
                      </View>
                      <View style={styles.coinFieldRight}>
                        {liveQuote ? (
                          <Text style={[TYPOGRAPHY.callout, TABULAR_NUMS, { color: colors.textSecondary, fontWeight: '600' }]}>
                            {formatUsdPrice(liveQuote.priceUsd)}
                          </Text>
                        ) : null}
                        <ChevronRight size={16} color={colors.textTertiary} strokeWidth={2} />
                      </View>
                    </Pressable>
                  </View>

                  <InputField
                    label="Quantity Held"
                    value={quantityText}
                    onChangeText={setQuantityText}
                    keyboardType="decimal-pad"
                    placeholder="e.g. 0.25"
                    helperText={
                      liveEstimateUsd !== null
                        ? `Live value ≈ ${formatUsdPrice(liveEstimateUsd)} (${formatUsdPrice(
                            liveQuote!.priceUsd,
                          )} / ${cleanSymbol})`
                        : liveQuote
                          ? `Live price: ${formatUsdPrice(liveQuote.priceUsd)}`
                          : 'Live USD value updates automatically when online'
                    }
                  />

                  <InputField
                    label="Entry / Buy Price in USD"
                    value={avgBuyText}
                    onChangeText={setAvgBuyText}
                    keyboardType="decimal-pad"
                    placeholder={liveQuote ? String(liveQuote.priceUsd) : 'e.g. 64000'}
                    helperText="Shown as your Entry reference line on the coin's trend chart"
                    rightElement={
                      liveQuote ? (
                        <Pressable
                          onPress={() => {
                            haptics.selection();
                            setAvgBuyText(String(liveQuote.priceUsd));
                          }}
                          hitSlop={6}
                          accessibilityRole="button"
                          accessibilityLabel="Use live price"
                          style={({ pressed }) => [
                            styles.useLiveBtn,
                            {
                              backgroundColor: colors.accentSoft,
                              opacity: pressed ? 0.72 : 1,
                            },
                          ]}
                        >
                          <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]}>
                            Use live
                          </Text>
                        </Pressable>
                      ) : undefined
                    }
                  />

                  <InputField
                    label="Platform / Wallet (optional)"
                    value={platform}
                    onChangeText={setPlatform}
                    placeholder="e.g. Ledger, MetaMask, Bybit"
                  />
                </View>
              ) : (
                <View style={styles.paneFields}>
                  <View style={{ gap: 6 }}>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginLeft: 2 }]}>
                      Asset Class
                    </Text>
                    <Pressable
                      onPress={() => {
                        haptics.selection();
                        setAssetClassPickerOpen(true);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Select asset class, currently ${ASSET_CLASS_META[assetClass].label}`}
                      style={({ pressed }) => [
                        styles.coinField,
                        {
                          backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.assetClassIconWrap,
                          { backgroundColor: `${ASSET_CLASS_META[assetClass].color}18` },
                        ]}
                      >
                        {React.createElement(ASSET_CLASS_ICONS[assetClass], {
                          size: 17,
                          color: ASSET_CLASS_META[assetClass].color,
                          strokeWidth: 2,
                        })}
                      </View>
                      <View style={styles.coinFieldCopy}>
                        <Text
                          style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, fontWeight: '600' }]}
                          numberOfLines={1}
                        >
                          {ASSET_CLASS_META[assetClass].label}
                        </Text>
                        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]} numberOfLines={1}>
                          {ASSET_CLASS_HINTS[assetClass]}
                        </Text>
                      </View>
                      <ChevronRight size={16} color={colors.textTertiary} strokeWidth={2} />
                    </Pressable>
                  </View>

                  <InputField
                    label="Investment / Account Name"
                    value={name}
                    onChangeText={setName}
                    placeholder="e.g. IC Markets Forex, S&P 500 ETF, Gold"
                  />

                  <InputField
                    label="Platform / Broker"
                    value={platform}
                    onChangeText={setPlatform}
                    placeholder="e.g. MetaTrader 5, Interactive Brokers, Exness"
                  />

                  <View style={{ gap: 6 }}>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginLeft: 2 }]}>
                      Currency
                    </Text>
                    <Pressable
                      onPress={() => {
                        haptics.selection();
                        setCurrencyPickerOpen(true);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Select currency, currently ${currencyCode}`}
                      style={({ pressed }) => [
                        styles.coinField,
                        {
                          backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.assetClassIconWrap,
                          { backgroundColor: colors.accentSoft },
                        ]}
                      >
                        <Text style={[TYPOGRAPHY.callout, { color: colors.accent, fontWeight: '700' }]}>
                          {getCurrencyInfo(currencyCode).symbol}
                        </Text>
                      </View>
                      <View style={styles.coinFieldCopy}>
                        <Text
                          style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, fontWeight: '600' }]}
                          numberOfLines={1}
                        >
                          {getCurrencyInfo(currencyCode).code}
                        </Text>
                        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]} numberOfLines={1}>
                          {getCurrencyInfo(currencyCode).name}
                        </Text>
                      </View>
                      <ChevronRight size={16} color={colors.textTertiary} strokeWidth={2} />
                    </Pressable>
                  </View>

                  <InputField
                    label={`Current Value (${currencyCode})`}
                    value={balanceText}
                    onChangeText={setBalanceText}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                  />

                  <InputField
                    label={`Total Invested / Entry Cost (${currencyCode}, optional)`}
                    value={costBasisText}
                    onChangeText={setCostBasisText}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                    helperText="Optional — unlocks gain/loss % tracking"
                  />
                </View>
              )
            }
          />
        )}

        {/* Optional Cash/Bank deduction (OFF by default so existing holdings don't subtract cash) */}
        {!editingItem && cashAccounts.length > 0 ? (
          <View
            style={[
              styles.cashLinkBox,
              { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
            ]}
          >
            <View style={styles.cashLinkHeader}>
              <View style={{ flex: 1 }}>
                <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                  Deduct from a Cash / Bank card?
                </Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                  Leave off if you already owned this before today.
                </Text>
              </View>
              <AccentSwitch value={deductFromCash} onValueChange={setDeductFromCash} />
            </View>

            {deductFromCash ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                {cashAccounts.map((acc) => {
                  const selected = selectedCashAccountId === acc.id;
                  return (
                    <Pressable
                      key={acc.id}
                      onPress={() => {
                        haptics.selection();
                        setSelectedCashAccountId(acc.id);
                      }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: selected ? colors.accentSoft : colors.surface,
                          borderColor: selected ? colors.accent : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          TYPOGRAPHY.caption,
                          {
                            color: selected ? colors.accent : colors.textPrimary,
                            fontWeight: selected ? '700' : '500',
                          },
                        ]}
                      >
                        {acc.name} ({formatMoney(acc.currentBalanceMinor, acc.currencyCode)})
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}
          </View>
        ) : null}

        {!isBuyMore ? (
          <InputField
            label="Notes (optional)"
            value={notes}
            onChangeText={setNotes}
            placeholder="Strategy, target price, or reminder"
          />
        ) : null}

        {error ? (
          <Text style={[TYPOGRAPHY.caption, { color: colors.expense }]}>{error}</Text>
        ) : null}
      </View>

      {/* Searchable Coin Picker BottomSheet */}
      <BottomSheet
        visible={coinPickerOpen}
        onClose={() => {
          setCoinQuery('');
          setCoinPickerOpen(false);
        }}
        title="Choose Coin"
        maxHeightPct={0.8}
        headerContent={
          <View style={styles.pickerSearchWrap}>
            <View
              style={[
                styles.pickerSearchBox,
                { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
              ]}
            >
              <Search size={15} color={colors.textTertiary} strokeWidth={2} />
              <TextInput
                value={coinQuery}
                onChangeText={setCoinQuery}
                placeholder="Search Bitcoin, ETH, SOL, or type ticker…"
                placeholderTextColor={colors.textTertiary}
                autoCapitalize="none"
                autoCorrect={false}
                style={[TYPOGRAPHY.callout, styles.pickerSearchInput, { color: colors.textPrimary }]}
              />
              {coinQuery.length > 0 ? (
                <Pressable
                  onPress={() => setCoinQuery('')}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Clear coin search"
                >
                  <X size={15} color={colors.textTertiary} strokeWidth={2} />
                </Pressable>
              ) : null}
            </View>
          </View>
        }
        contentStyle={{ paddingTop: SPACING.xs }}
      >
        <View style={styles.pickerList}>
          {filteredCoins ? (
            <>
              {filteredCoins.map((c, idx) => {
                const active = cleanSymbol === c.symbol;
                const q = quotes[c.symbol];
                return (
                  <React.Fragment key={c.symbol}>
                    <Pressable
                      onPress={() => selectCoin(c.symbol, c.name)}
                      style={({ pressed }) => [
                        styles.coinListRow,
                        (active || pressed) && {
                          backgroundColor: active ? colors.surfaceSubtle : colors.surfacePressed,
                        },
                      ]}
                    >
                      <CoinLogo symbol={c.symbol} size={30} />
                      <View style={styles.coinFieldCopy}>
                        <Text
                          style={[
                            TYPOGRAPHY.callout,
                            { color: colors.textPrimary, fontWeight: active ? '700' : '600' },
                          ]}
                          numberOfLines={1}
                        >
                          {c.name}
                        </Text>
                        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                          {c.symbol}
                        </Text>
                      </View>
                      <View style={styles.coinFieldRight}>
                        {q ? (
                          <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textSecondary }]}>
                            {formatUsdPrice(q.priceUsd)}
                          </Text>
                        ) : null}
                        {active ? <Check size={16} color={colors.accent} strokeWidth={2.5} /> : null}
                      </View>
                    </Pressable>
                    {idx < filteredCoins.length - 1 ? (
                      <View style={[styles.pickerDivider, { backgroundColor: colors.hairline }]} />
                    ) : null}
                  </React.Fragment>
                );
              })}

              {/^[A-Za-z0-9]{2,12}$/.test(coinQuery.trim()) &&
              !CRYPTO_CATALOG.some((c) => c.symbol === coinQuery.trim().toUpperCase()) ? (
                <Pressable
                  onPress={() => selectCoin(coinQuery.trim().toUpperCase())}
                  style={({ pressed }) => [
                    styles.coinListRow,
                    {
                      marginTop: filteredCoins.length > 0 ? SPACING.xs : 0,
                      backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                    },
                  ]}
                >
                  <CoinLogo symbol={coinQuery.trim().toUpperCase()} size={30} />
                  <View style={styles.coinFieldCopy}>
                    <Text style={[TYPOGRAPHY.callout, { color: colors.accent, fontWeight: '600' }]}>
                      Use custom ticker “{coinQuery.trim().toUpperCase()}”
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                      Track any symbol with live market lookup
                    </Text>
                  </View>
                </Pressable>
              ) : filteredCoins.length === 0 ? (
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    { color: colors.textTertiary, textAlign: 'center', paddingVertical: SPACING.lg },
                  ]}
                >
                  No matching coins — enter a 2–12 character ticker
                </Text>
              ) : null}
            </>
          ) : (
            <>
              <Text style={[TYPOGRAPHY.eyebrow, styles.pickerEyebrow, { color: colors.textTertiary }]}>
                POPULAR
              </Text>
              <View style={styles.popularGrid}>
                {POPULAR_COINS.map((c) => {
                  const active = cleanSymbol === c.symbol;
                  return (
                    <Pressable
                      key={c.symbol}
                      onPress={() => selectCoin(c.symbol, c.name)}
                      style={({ pressed }) => [
                        styles.popularTile,
                        {
                          backgroundColor: active
                            ? colors.accentSoft
                            : pressed
                              ? colors.surfacePressed
                              : colors.surfaceSubtle,
                          borderColor: active ? colors.accent : colors.border,
                        },
                      ]}
                    >
                      <CoinLogo symbol={c.symbol} size={28} />
                      <Text
                        style={[
                          TYPOGRAPHY.callout,
                          { color: active ? colors.accent : colors.textPrimary, fontWeight: '700' },
                        ]}
                        numberOfLines={1}
                      >
                        {c.symbol}
                      </Text>
                      <Text
                        style={[
                          TYPOGRAPHY.caption,
                          { color: active ? colors.accent : colors.textTertiary, fontSize: 11 },
                        ]}
                        numberOfLines={1}
                      >
                        {c.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text
                style={[
                  TYPOGRAPHY.eyebrow,
                  styles.pickerEyebrow,
                  { color: colors.textTertiary, marginTop: SPACING.sm },
                ]}
              >
                ALL COINS
              </Text>
              {CRYPTO_CATALOG.slice(6).map((c, idx, arr) => {
                const active = cleanSymbol === c.symbol;
                const q = quotes[c.symbol];
                return (
                  <React.Fragment key={c.symbol}>
                    <Pressable
                      onPress={() => selectCoin(c.symbol, c.name)}
                      style={({ pressed }) => [
                        styles.coinListRow,
                        (active || pressed) && {
                          backgroundColor: active ? colors.surfaceSubtle : colors.surfacePressed,
                        },
                      ]}
                    >
                      <CoinLogo symbol={c.symbol} size={30} />
                      <View style={styles.coinFieldCopy}>
                        <Text
                          style={[
                            TYPOGRAPHY.callout,
                            { color: colors.textPrimary, fontWeight: active ? '700' : '600' },
                          ]}
                          numberOfLines={1}
                        >
                          {c.name}
                        </Text>
                        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                          {c.symbol}
                        </Text>
                      </View>
                      <View style={styles.coinFieldRight}>
                        {q ? (
                          <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textSecondary }]}>
                            {formatUsdPrice(q.priceUsd)}
                          </Text>
                        ) : null}
                        {active ? <Check size={16} color={colors.accent} strokeWidth={2.5} /> : null}
                      </View>
                    </Pressable>
                    {idx < arr.length - 1 ? (
                      <View style={[styles.pickerDivider, { backgroundColor: colors.hairline }]} />
                    ) : null}
                  </React.Fragment>
                );
              })}
            </>
          )}
        </View>
      </BottomSheet>

      {/* Structured Asset Class Picker BottomSheet */}
      <BottomSheet
        visible={assetClassPickerOpen}
        onClose={() => setAssetClassPickerOpen(false)}
        title="Asset Class"
        subtitle="Categorize this investment for portfolio allocation"
        maxHeightPct={0.7}
      >
        <View style={styles.pickerList}>
          {PLATFORM_CLASSES.map((cls, idx) => {
            const active = assetClass === cls;
            const meta = ASSET_CLASS_META[cls];
            return (
              <React.Fragment key={cls}>
                <Pressable
                  onPress={() => {
                    haptics.selection();
                    setAssetClass(cls);
                    setAssetClassPickerOpen(false);
                  }}
                  style={({ pressed }) => [
                    styles.coinListRow,
                    (active || pressed) && {
                      backgroundColor: active ? colors.surfaceSubtle : colors.surfacePressed,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.assetClassIconWrap,
                      { backgroundColor: `${meta.color}18` },
                    ]}
                  >
                    {React.createElement(ASSET_CLASS_ICONS[cls], {
                      size: 17,
                      color: meta.color,
                      strokeWidth: 2,
                    })}
                  </View>
                  <View style={styles.coinFieldCopy}>
                    <Text
                      style={[
                        TYPOGRAPHY.callout,
                        { color: colors.textPrimary, fontWeight: active ? '700' : '600' },
                      ]}
                    >
                      {meta.label}
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                      {ASSET_CLASS_HINTS[cls]}
                    </Text>
                  </View>
                  {active ? <Check size={16} color={colors.accent} strokeWidth={2.5} /> : null}
                </Pressable>
                {idx < PLATFORM_CLASSES.length - 1 ? (
                  <View style={[styles.pickerDivider, { backgroundColor: colors.hairline }]} />
                ) : null}
              </React.Fragment>
            );
          })}
        </View>
      </BottomSheet>

      {/* Searchable Currency Picker BottomSheet */}
      <CurrencyPickerDialog
        visible={currencyPickerOpen}
        value={currencyCode}
        title="Investment Currency"
        onSelect={(code) => setCurrencyCode(code)}
        onClose={() => setCurrencyPickerOpen(false)}
      />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: SPACING.md,
    paddingBottom: SPACING.md,
  },
  paneFields: {
    gap: SPACING.md,
  },
  summaryBox: {
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.sm,
    gap: 4,
  },
  chipRow: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  cashLinkBox: {
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.sm,
    gap: SPACING.sm,
  },
  cashLinkHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  coinField: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 11,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  coinFieldCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  coinFieldRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  useLiveBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  pickerSearchWrap: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.xs,
  },
  pickerSearchBox: {
    height: 40,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pickerSearchInput: {
    flex: 1,
    paddingVertical: 0,
  },
  pickerList: {
    gap: 2,
  },
  pickerEyebrow: {
    marginBottom: 6,
    marginLeft: 2,
    letterSpacing: 0.6,
  },
  popularGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 4,
  },
  popularTile: {
    width: '31%',
    flexGrow: 1,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  coinListRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 8,
    paddingVertical: 10,
    borderRadius: RADII.md,
  },
  assetClassIconWrap: {
    width: 34,
    height: 34,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  assetClassDotLg: {
    width: 11,
    height: 11,
    borderRadius: 6,
  },
  pickerDivider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 8,
  },
});
