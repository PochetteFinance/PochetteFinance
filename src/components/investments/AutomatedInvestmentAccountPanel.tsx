import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Lock, WifiOff } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { Button, Card } from '@/components/ui';
import { useEntitlements } from '@/membership/access';
import { openScreen } from '@/utils/openScreen';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { useFinanceStore } from '@/store/useFinanceStore';
import { useInvestmentStore } from '@/store/useInvestmentStore';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import type { Account } from '@/types/domain';
import { BinanceTab } from './BinanceTab';
import { CoinDetailSheet } from './CoinDetailSheet';

export interface AutomatedInvestmentAccountPanelProps {
  account: Account;
  masked: boolean;
  /** Increment to open Security & Connection Controls sheet from hero action button */
  securityActionSignal?: number;
}

export function AutomatedInvestmentAccountPanel({
  account,
  masked,
  securityActionSignal = 0,
}: AutomatedInvestmentAccountPanelProps) {
  const { colors } = useTheme();
  const isOnline = useOnlineStatus();
  const { canUseLiveInvestmentSync } = useEntitlements();

  const exchangeRates = useFinanceStore((s) => s.exchangeRates);

  const isSyncingBinance = useInvestmentStore((s) => s.isSyncingBinance);
  const hasLocalBinanceCreds = useInvestmentStore((s) => s.hasLocalBinanceCreds);
  const lastBinanceError = useInvestmentStore((s) => s.lastBinanceError);
  const binance = useInvestmentStore((s) => s.binance);
  const preferences = useInvestmentStore((s) => s.preferences);
  const watchlist = useInvestmentStore((s) => s.watchlist);
  const quotes = useInvestmentStore((s) => s.quotes);

  const hydrate = useInvestmentStore((s) => s.hydrate);
  const connectBinance = useInvestmentStore((s) => s.connectBinance);
  const refreshBinance = useInvestmentStore((s) => s.refreshBinance);
  const disconnectBinance = useInvestmentStore((s) => s.disconnectBinance);
  const setPreferences = useInvestmentStore((s) => s.setPreferences);
  const addToWatchlist = useInvestmentStore((s) => s.addToWatchlist);
  const removeFromWatchlist = useInvestmentStore((s) => s.removeFromWatchlist);

  const [selectedCoinSymbol, setSelectedCoinSymbol] = useState<string | null>(null);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const selectedCoinQuote = selectedCoinSymbol
    ? quotes[selectedCoinSymbol.toUpperCase()] ?? null
    : null;
  const selectedCoinStarred = selectedCoinSymbol
    ? watchlist.some((c) => c.symbol.toUpperCase() === selectedCoinSymbol.toUpperCase())
    : false;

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
            You&apos;re offline. Live API sync requires an internet connection — showing your last synced balances.
          </Text>
        </View>
      ) : null}

      {!canUseLiveInvestmentSync ? (
        <Card padding="md" style={{ gap: SPACING.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.xs }}>
            <Lock size={16} color={colors.accent} strokeWidth={2} />
            <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary, flex: 1 }]}>
              Live investment sync is included in Pro
            </Text>
          </View>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 18 }]}>
            Upgrade to Pochette Pro to connect or refresh live exchange balances. Any previously synced holdings remain viewable read-only.
          </Text>
          <Button
            title="View Pro"
            size="sm"
            onPress={() => openScreen('/settings/membership?plan=pro')}
          />
        </Card>
      ) : null}

      <BinanceTab
        binance={binance}
        hasLocalCreds={hasLocalBinanceCreds}
        hideDust={preferences.hideDust}
        masked={masked}
        isOnline={isOnline && canUseLiveInvestmentSync}
        isSyncing={isSyncingBinance}
        lastError={lastBinanceError}
        baseCurrency={account.currencyCode}
        exchangeRates={exchangeRates}
        quotes={quotes}
        securityActionSignal={securityActionSignal}
        onConnect={async (key, secret) => {
          await connectBinance({ apiKey: key, apiSecret: secret });
        }}
        onRefresh={async () => {
          await refreshBinance();
        }}
        onDisconnect={async () => {
          await disconnectBinance();
        }}
        onToggleHideDust={(hide) => void setPreferences({ hideDust: hide })}
        onSelectCoin={(sym) => setSelectedCoinSymbol(sym)}
      />

      <CoinDetailSheet
        visible={Boolean(selectedCoinSymbol)}
        symbol={selectedCoinSymbol}
        quote={selectedCoinQuote}
        binanceHoldings={binance.holdings}
        binanceTotalUsd={binance.totalUsd}
        costBasis={
          selectedCoinSymbol
            ? binance.costBasisByAsset?.[selectedCoinSymbol.toUpperCase()] ?? null
            : null
        }
        trades={binance.trades ?? []}
        openOrders={binance.openOrders ?? []}
        readOnly
        isStarred={selectedCoinStarred}
        isOnline={isOnline}
        masked={masked}
        onClose={() => setSelectedCoinSymbol(null)}
        onToggleStar={(sym) => {
          if (selectedCoinStarred) void removeFromWatchlist(sym);
          else void addToWatchlist(sym);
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
});
