import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Check, Wallet } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { BottomSheet, Button, Card, InputField } from '@/components/ui';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import type { Account } from '@/types/domain';
import type {
  CoinMarketQuote,
  ManualInvestment,
  SellManualInvestmentInput,
} from '@/types/investments';
import { haptics } from '@/utils/haptics';
import { formatMoney, minorToMajorNumber, parseAmountToMinor } from '@/utils/money';
import { formatCryptoQuantity, formatUsdPrice, parseFlexibleDecimal } from './formatters';

const PERCENT_PRESETS = [25, 50, 100] as const;

export interface SellInvestmentSheetProps {
  visible: boolean;
  item: ManualInvestment | null;
  quote: CoinMarketQuote | null;
  cashAccounts: readonly Account[];
  onClose: () => void;
  onConfirmSell: (input: SellManualInvestmentInput) => Promise<void>;
}

export function SellInvestmentSheet({
  visible,
  item,
  quote,
  cashAccounts,
  onClose,
  onConfirmSell,
}: SellInvestmentSheetProps) {
  const { colors } = useTheme();
  const [qtyText, setQtyText] = useState('');
  const [sellPriceText, setSellPriceText] = useState('');
  const [proceedsText, setProceedsText] = useState('');
  const [sellAll, setSellAll] = useState(false);
  const [depositAccountId, setDepositAccountId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const sessionKey = `${visible ? '1' : '0'}:${item?.id ?? ''}`;
  const [lastSession, setLastSession] = useState(sessionKey);
  if (sessionKey !== lastSession) {
    setLastSession(sessionKey);
    if (visible && item) {
      setError(null);
      setSellAll(true);
      setDepositAccountId(cashAccounts[0]?.id ?? null);
      if (item.mode === 'crypto_holding') {
        setQtyText(item.quantity != null ? String(item.quantity) : '');
        const live = quote?.priceUsd ?? item.avgBuyPriceUsd ?? 0;
        setSellPriceText(live > 0 ? String(Number(live.toFixed(4))) : '');
        setProceedsText('');
      } else {
        setQtyText('');
        setSellPriceText('');
        setProceedsText(
          item.currentValueMinor > 0
            ? String(minorToMajorNumber(item.currentValueMinor, item.currencyCode))
            : '',
        );
      }
    }
  }

  const isCrypto = Boolean(item && item.mode === 'crypto_holding' && item.symbol);

  const preview = useMemo(() => {
    if (!item) return null;
    if (isCrypto) {
      const qty = parseFlexibleDecimal(qtyText);
      const price = parseFlexibleDecimal(sellPriceText);
      if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price <= 0) return null;
      const proceedsUsd = qty * price;
      const realizedPnlUsd =
        item.avgBuyPriceUsd != null && item.avgBuyPriceUsd > 0
          ? (price - item.avgBuyPriceUsd) * qty
          : null;
      return {
        proceedsLabel: formatUsdPrice(proceedsUsd),
        pnlLabel:
          realizedPnlUsd != null
            ? `${realizedPnlUsd >= 0 ? '+' : '-'}${formatUsdPrice(Math.abs(realizedPnlUsd))}`
            : null,
        pnlPositive: (realizedPnlUsd ?? 0) >= 0,
      };
    }

    const minor = parseAmountToMinor(proceedsText, item.currencyCode);
    if (minor === null || minor <= 0) return null;
    let pnlMinor: number | null = null;
    if (item.costBasisMinor != null && item.costBasisMinor > 0 && item.currentValueMinor > 0) {
      const ratio = sellAll ? 1 : Math.min(1, minor / item.currentValueMinor);
      pnlMinor = minor - Math.round(item.costBasisMinor * ratio);
    }
    return {
      proceedsLabel: formatMoney(minor, item.currencyCode),
      pnlLabel:
        pnlMinor != null
          ? `${pnlMinor >= 0 ? '+' : ''}${formatMoney(pnlMinor, item.currencyCode)}`
          : null,
      pnlPositive: (pnlMinor ?? 0) >= 0,
    };
  }, [item, isCrypto, qtyText, sellPriceText, proceedsText, sellAll]);

  if (!item) return null;

  const applyPercent = (pct: number) => {
    haptics.selection();
    setSellAll(pct === 100);
    if (isCrypto && item.quantity != null) {
      const val = pct === 100 ? item.quantity : Number(((item.quantity * pct) / 100).toFixed(8));
      setQtyText(String(val));
    } else {
      const minor =
        pct === 100 ? item.currentValueMinor : Math.round((item.currentValueMinor * pct) / 100);
      setProceedsText(String(minorToMajorNumber(minor, item.currencyCode)));
    }
  };

  const handleConfirm = async () => {
    setError(null);
    if (isCrypto) {
      const qty = parseFlexibleDecimal(qtyText);
      const price = parseFlexibleDecimal(sellPriceText);
      if (!Number.isFinite(qty) || qty <= 0) {
        setError('Enter a valid quantity to sell.');
        return;
      }
      if (item.quantity != null && qty > item.quantity + 1e-8) {
        setError(`You only hold ${formatCryptoQuantity(item.quantity)} ${item.symbol}.`);
        return;
      }
      if (!Number.isFinite(price) || price <= 0) {
        setError('Enter a valid sale price in USD.');
        return;
      }

      setSaving(true);
      try {
        await onConfirmSell({
          investmentId: item.id,
          quantitySold: qty,
          sellPriceUsd: price,
          sellAll: sellAll || (item.quantity != null && qty >= item.quantity - 1e-8),
          depositAccountId,
        });
        haptics.success();
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not complete sale.');
      } finally {
        setSaving(false);
      }
      return;
    }

    const minor = parseAmountToMinor(proceedsText, item.currencyCode);
    if (minor === null || minor <= 0) {
      setError('Enter a valid sale / withdrawal amount.');
      return;
    }

    setSaving(true);
    try {
      await onConfirmSell({
        investmentId: item.id,
        proceedsMinor: minor,
        sellAll: sellAll || minor >= item.currentValueMinor,
        depositAccountId,
      });
      haptics.success();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete sale.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={`Sell ${isCrypto ? item.symbol : item.name}`}
      subtitle={
        isCrypto && item.quantity != null
          ? `Available: ${formatCryptoQuantity(item.quantity)} ${item.symbol}`
          : `Current balance: ${formatMoney(item.currentValueMinor, item.currencyCode)}`
      }
      maxHeightPct={0.9}
      footer={
        <Button
          title={depositAccountId ? 'Confirm Sell & Deposit to Card' : 'Confirm Sell (Tracking Only)'}
          fullWidth
          loading={saving}
          onPress={() => void handleConfirm()}
        />
      }
    >
      <View style={styles.form}>
        {/* Quick % pills */}
        <View style={styles.pctRow}>
          {PERCENT_PRESETS.map((pct) => (
            <Pressable
              key={pct}
              onPress={() => applyPercent(pct)}
              style={[
                styles.pctChip,
                {
                  backgroundColor:
                    pct === 100 && sellAll ? colors.accentSoft : colors.surfaceSubtle,
                  borderColor: pct === 100 && sellAll ? colors.accent : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  TABULAR_NUMS,
                  {
                    color: pct === 100 && sellAll ? colors.accent : colors.textPrimary,
                    fontWeight: '700',
                  },
                ]}
              >
                {pct === 100 ? 'Sell All (100%)' : `${pct}%`}
              </Text>
            </Pressable>
          ))}
        </View>

        {isCrypto ? (
          <>
            <InputField
              label={`Quantity to Sell (${item.symbol})`}
              value={qtyText}
              onChangeText={(t) => {
                setQtyText(t);
                setSellAll(false);
              }}
              keyboardType="decimal-pad"
              placeholder="0.00"
            />
            <InputField
              label="Sale Price per Coin (USD)"
              value={sellPriceText}
              onChangeText={setSellPriceText}
              keyboardType="decimal-pad"
              placeholder="0.00"
              helperText={
                quote ? `Live market price: ${formatUsdPrice(quote.priceUsd)}` : undefined
              }
            />
          </>
        ) : (
          <InputField
            label={`Sale / Withdrawal Amount (${item.currencyCode})`}
            value={proceedsText}
            onChangeText={(t) => {
              setProceedsText(t);
              setSellAll(false);
            }}
            keyboardType="decimal-pad"
            placeholder="0.00"
          />
        )}

        {/* Proceeds & Realized P/L Preview */}
        {preview ? (
          <Card style={{ gap: 6 }}>
            <View style={styles.previewRow}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                Total Sale Proceeds
              </Text>
              <Text style={[TYPOGRAPHY.headline, TABULAR_NUMS, { color: colors.textPrimary }]}>
                {preview.proceedsLabel}
              </Text>
            </View>
            {preview.pnlLabel ? (
              <View style={styles.previewRow}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                  Realized Profit / Loss
                </Text>
                <Text
                  style={[
                    TYPOGRAPHY.callout,
                    TABULAR_NUMS,
                    {
                      color: preview.pnlPositive ? colors.income : colors.expense,
                      fontWeight: '700',
                    },
                  ]}
                >
                  {preview.pnlLabel}
                </Text>
              </View>
            ) : null}
          </Card>
        ) : null}

        {/* Deposit destination question */}
        <View style={{ gap: SPACING.xs + 2 }}>
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
            Deposit proceeds into a Cash / Bank card?
          </Text>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
            Choose a card to move the money into your Available balance, or keep it tracking-only.
          </Text>

          <View style={styles.destList}>
            {cashAccounts.map((acc) => {
              const selected = depositAccountId === acc.id;
              return (
                <Pressable
                  key={acc.id}
                  onPress={() => {
                    haptics.selection();
                    setDepositAccountId(acc.id);
                  }}
                  style={[
                    styles.destRow,
                    {
                      backgroundColor: selected ? colors.accentSoft : colors.surfaceSubtle,
                      borderColor: selected ? colors.accent : colors.border,
                    },
                  ]}
                >
                  <Wallet size={17} color={selected ? colors.accent : colors.textSecondary} />
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        TYPOGRAPHY.callout,
                        { color: colors.textPrimary, fontWeight: selected ? '700' : '500' },
                      ]}
                    >
                      {acc.name}
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textSecondary }]}>
                      {formatMoney(acc.currentBalanceMinor, acc.currencyCode)}
                    </Text>
                  </View>
                  {selected ? <Check size={17} color={colors.accent} strokeWidth={2.5} /> : null}
                </Pressable>
              );
            })}

            <Pressable
              onPress={() => {
                haptics.selection();
                setDepositAccountId(null);
              }}
              style={[
                styles.destRow,
                {
                  backgroundColor: depositAccountId === null ? colors.accentSoft : colors.surfaceSubtle,
                  borderColor: depositAccountId === null ? colors.accent : colors.border,
                },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    TYPOGRAPHY.callout,
                    {
                      color: colors.textPrimary,
                      fontWeight: depositAccountId === null ? '700' : '500',
                    },
                  ]}
                >
                  Don&apos;t deposit (tracking only)
                </Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                  Updates your investment holding without changing Cash/Bank cards
                </Text>
              </View>
              {depositAccountId === null ? (
                <Check size={17} color={colors.accent} strokeWidth={2.5} />
              ) : null}
            </Pressable>
          </View>
        </View>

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
  pctRow: {
    flexDirection: 'row',
    gap: SPACING.xs + 2,
  },
  pctChip: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  destList: {
    gap: SPACING.xs + 2,
    marginTop: 2,
  },
  destRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
});
