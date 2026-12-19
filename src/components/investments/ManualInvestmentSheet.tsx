import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/Typography';
import {
  AccentSwitch,
  BottomSheet,
  Button,
  InputField,
  SegmentedControl,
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
import { FEATURED_CURRENCIES } from '@/utils/currencies';
import { haptics } from '@/utils/haptics';
import { formatMoney, minorToMajorNumber, parseAmountToMinor } from '@/utils/money';
import { formatCryptoQuantity, formatUsdPrice } from './formatters';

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

const QUICK_COINS = CRYPTO_CATALOG.slice(0, 10);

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
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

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
  const parsedQty = Number(quantityText.replace(/,/g, '.'));
  const parsedPrice = Number(avgBuyText.replace(/,/g, '.'));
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

  const currencies = useMemo(() => {
    const base = defaultCurrency.toUpperCase();
    const list = FEATURED_CURRENCIES.slice(0, 6);
    if (!list.includes(base as (typeof list)[number])) {
      return [base, ...list];
    }
    return list;
  }, [defaultCurrency]);

  const handleSubmit = async () => {
    setError(null);

    if (isBuyMore && buyMoreItem && onBuyMore) {
      const qty = Number(quantityText.replace(/,/g, '.'));
      if (!Number.isFinite(qty) || qty <= 0) {
        setError('Enter a valid quantity to buy.');
        return;
      }
      const price = avgBuyText.trim()
        ? Number(avgBuyText.replace(/,/g, '.'))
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
      const qty = Number(quantityText.replace(/,/g, '.'));
      if (!Number.isFinite(qty) || qty <= 0) {
        setError('Enter a valid coin quantity greater than 0.');
        return;
      }
      const avgBuy = avgBuyText.trim() ? Number(avgBuyText.replace(/,/g, '.')) : null;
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
        {!editingItem && !isBuyMore ? (
          <SegmentedControl
            options={MODE_OPTIONS}
            value={mode}
            onChange={(val) => {
              haptics.selection();
              setMode(val);
              setError(null);
            }}
          />
        ) : null}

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
        ) : mode === 'crypto_holding' ? (
          <>
            <View style={{ gap: SPACING.xs }}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Popular coins</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                {QUICK_COINS.map((c) => {
                  const selected = cleanSymbol === c.symbol;
                  return (
                    <Pressable
                      key={c.symbol}
                      onPress={() => {
                        haptics.selection();
                        setSymbol(c.symbol);
                        if (!name.trim() || CRYPTO_CATALOG.some((k) => k.name === name.trim())) {
                          setName(c.name);
                        }
                      }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: selected ? colors.accentSoft : colors.surfaceSubtle,
                          borderColor: selected ? colors.accent : colors.border,
                        },
                      ]}
                    >
                      <CoinLogo symbol={c.symbol} size={18} />
                      <Text
                        style={[
                          TYPOGRAPHY.caption,
                          {
                            color: selected ? colors.accent : colors.textPrimary,
                            fontWeight: selected ? '700' : '500',
                          },
                        ]}
                      >
                        {c.symbol}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            <InputField
              label="Coin Symbol"
              value={symbol}
              onChangeText={(t) => setSymbol(t.toUpperCase())}
              autoCapitalize="characters"
              placeholder="e.g. BTC, ETH, SOL"
            />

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
              placeholder="e.g. 64000"
              helperText="Shown as your Entry reference line on the coin's trend chart"
            />

            <InputField
              label="Platform / Wallet (optional)"
              value={platform}
              onChangeText={setPlatform}
              placeholder="e.g. Ledger, MetaMask, Bybit"
            />
          </>
        ) : (
          <>
            <View style={{ gap: SPACING.xs }}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Asset class</Text>
              <View style={styles.wrapRow}>
                {PLATFORM_CLASSES.map((cls) => {
                  const selected = assetClass === cls;
                  const meta = ASSET_CLASS_META[cls];
                  return (
                    <Pressable
                      key={cls}
                      onPress={() => {
                        haptics.selection();
                        setAssetClass(cls);
                      }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: selected ? colors.accentSoft : colors.surfaceSubtle,
                          borderColor: selected ? colors.accent : colors.border,
                        },
                      ]}
                    >
                      <View style={[styles.dot, { backgroundColor: meta.color }]} />
                      <Text
                        style={[
                          TYPOGRAPHY.caption,
                          {
                            color: selected ? colors.accent : colors.textPrimary,
                            fontWeight: selected ? '700' : '500',
                          },
                        ]}
                      >
                        {meta.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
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

            <View style={{ gap: SPACING.xs }}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Currency</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                {currencies.map((code) => {
                  const selected = currencyCode.toUpperCase() === code;
                  return (
                    <Pressable
                      key={code}
                      onPress={() => {
                        haptics.selection();
                        setCurrencyCode(code);
                      }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: selected ? colors.accentSoft : colors.surfaceSubtle,
                          borderColor: selected ? colors.accent : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          TYPOGRAPHY.caption,
                          TABULAR_NUMS,
                          {
                            color: selected ? colors.accent : colors.textPrimary,
                            fontWeight: selected ? '700' : '500',
                          },
                        ]}
                      >
                        {code}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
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
          </>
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
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: SPACING.md,
    paddingBottom: SPACING.md,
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
});
