import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  Trash2,
  WifiOff,
} from 'lucide-react-native';
import { Text } from '@/components/Typography';
import {
  AccentSwitch,
  BottomSheet,
  Button,
  Card,
  ConfirmDialog,
  Divider,
  EmptyState,
  InputField,
} from '@/components/ui';
import { ScrubLineChart } from '@/components/charts';
import { getCoinAccentColor } from '@/services/investments/cryptoCatalog';
import { usdToBaseMinor } from '@/services/investments/portfolioEngine';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import type { TimeSeriesPoint } from '@/types/analytics';
import type { ExchangeRate } from '@/types/domain';
import type {
  BinanceSyncSnapshot,
  BinanceWalletKind,
  CoinMarketQuote,
} from '@/types/investments';
import { haptics } from '@/utils/haptics';
import { resolveExchangeRate } from '@/utils/money';
import {
  formatCryptoQuantity,
  formatExactCurrencyAmount,
  formatRelativeSyncTime,
  formatSignedPct,
} from './formatters';
import { CoinSparkline } from './CoinSparkline';

const WALLET_LABELS: Record<BinanceWalletKind, string> = {
  spot: 'Spot',
  funding: 'Funding',
  earn: 'Earn',
};

const SETUP_STEPS: readonly { title: string; body: string }[] = [
  {
    title: 'Open Binance API Management',
    body: 'Sign in to Binance → Profile icon → Account → API Management → Create API (choose "System generated").',
  },
  {
    title: 'Label your key & pass 2FA',
    body: 'Give it a clear label such as "Pochette Read-Only" and complete Binance security verification.',
  },
  {
    title: 'Keep ONLY "Enable Reading" checked',
    body: 'Leave Spot & Margin Trading, Futures, Margin Loans, Internal Transfers, and Withdrawals UNCHECKED. Pochette automatically rejects any key with write permissions.',
  },
  {
    title: 'Leave IP access Unrestricted',
    body: 'Mobile devices change IPs often, so keep "Unrestricted" selected. Because only Reading is enabled, the key can never trade or withdraw funds.',
  },
  {
    title: 'Paste both keys below & verify',
    body: 'Copy your API Key and Secret Key once (Binance only shows the secret when created), paste them below, and tap Verify Read-Only & Connect.',
  },
];

export interface BinanceTabProps {
  binance: BinanceSyncSnapshot;
  hasLocalCreds: boolean;
  hideDust: boolean;
  masked: boolean;
  isOnline: boolean;
  isSyncing: boolean;
  lastError: string | null;
  baseCurrency: string;
  exchangeRates: readonly ExchangeRate[];
  quotes?: Record<string, CoinMarketQuote>;
  securityActionSignal?: number;
  onConnect: (apiKey: string, apiSecret: string) => Promise<void>;
  onRefresh: () => Promise<void>;
  onDisconnect: () => Promise<void>;
  onToggleHideDust: (hide: boolean) => void;
  onSelectCoin: (symbol: string) => void;
}

export function BinanceTab({
  binance,
  hasLocalCreds,
  hideDust,
  masked,
  isOnline,
  isSyncing,
  lastError,
  baseCurrency,
  exchangeRates,
  quotes = {},
  securityActionSignal = 0,
  onConnect,
  onRefresh,
  onDisconnect,
  onToggleHideDust,
  onSelectCoin,
}: BinanceTabProps) {
  const { colors } = useTheme();
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [guideOpen, setGuideOpen] = useState(true);
  const [securityOpen, setSecurityOpen] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);

  const [handledSecuritySignal, setHandledSecuritySignal] = useState(securityActionSignal);
  if (securityActionSignal !== handledSecuritySignal) {
    setHandledSecuritySignal(securityActionSignal);
    if (securityActionSignal > 0) {
      setSecurityOpen(true);
    }
  }

  const visibleHoldings = useMemo(() => {
    if (!hideDust) return binance.holdings;
    return binance.holdings.filter((h) => h.valueUsd >= 1);
  }, [binance.holdings, hideDust]);

  const hiddenDustCount = binance.holdings.length - visibleHoldings.length;

  const usdToBaseMultiplier = useMemo(() => {
    if (baseCurrency.toUpperCase() === 'USD') return 1;
    const rate = resolveExchangeRate('USD', baseCurrency, exchangeRates);
    return rate?.rate && rate.rate > 0 ? rate.rate : 1;
  }, [baseCurrency, exchangeRates]);

  const historySeries: TimeSeriesPoint[] = useMemo(
    () =>
      binance.dailyHistory.map((pt) => {
        const parts = pt.dateKey.split('-');
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const label =
          parts.length === 3
            ? `${months[Math.max(0, Math.min(11, Number(parts[1]) - 1))]} ${Number(parts[2])}`
            : pt.dateKey;
        return {
          key: pt.dateKey,
          dateIso: `${pt.dateKey}T00:00:00.000Z`,
          label,
          valueMinor: usdToBaseMinor(pt.totalUsd, baseCurrency, exchangeRates).minor,
        };
      }),
    [binance.dailyHistory, baseCurrency, exchangeRates],
  );

  const handleConnectSubmit = async () => {
    setLocalError(null);
    if (!isOnline) {
      setLocalError('You need an active internet connection to verify and connect Binance.');
      return;
    }
    if (!apiKey.trim() || !apiSecret.trim()) {
      setLocalError('Please enter both your Binance API Key and Secret Key.');
      return;
    }
    try {
      await onConnect(apiKey.trim(), apiSecret.trim());
      haptics.success();
      setApiKey('');
      setApiSecret('');
      setReconnecting(false);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to connect Binance.');
    }
  };

  const renderSecurityCard = (compact = false) => (
    <Card style={{ gap: SPACING.sm }}>
      <View style={styles.cardHeaderRow}>
        <View style={[styles.iconPill, { backgroundColor: colors.incomeSoft }]}>
          <ShieldCheck size={18} color={colors.income} strokeWidth={2.1} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
            Security & Privacy Guarantee
          </Text>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
            Strict read-only access · Zero trading or withdrawal capability
          </Text>
        </View>
      </View>

      <View style={styles.securityPoints}>
        <View style={styles.bulletRow}>
          <CheckCircle2 size={15} color={colors.income} style={{ marginTop: 2 }} />
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, flex: 1, lineHeight: 18 }]}>
            <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>Read-Only Enforced: </Text>
            Before saving, Pochette checks your key&apos;s permissions via Binance and automatically rejects any key that allows trading, transfers, margin, futures, or withdrawals.
          </Text>
        </View>
        <View style={styles.bulletRow}>
          <Lock size={15} color={colors.accent} style={{ marginTop: 2 }} />
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, flex: 1, lineHeight: 18 }]}>
            <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>Stored On-Device Only: </Text>
            {Platform.OS === 'web'
              ? 'On Web, your keys live in temporary browser session storage only (cleared when you close the tab) and pass through a stateless proxy that never saves or logs them. For hardware-encrypted storage, connect from the mobile app.'
              : 'On iOS & Android, your API key and secret are stored exclusively in encrypted hardware keychain storage (SecureStore) on this device—never uploaded to our servers or database.'}
          </Text>
        </View>
        {!compact ? (
          <View style={styles.bulletRow}>
            <KeyRound size={15} color={colors.textSecondary} style={{ marginTop: 2 }} />
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, flex: 1, lineHeight: 18 }]}>
              <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>Minimal Data Only: </Text>
              Pochette only reads your Spot, Funding, and Simple Earn balances plus your 30-day balance snapshot—nothing else—and you can wipe keys anytime in one tap.
            </Text>
          </View>
        ) : null}
      </View>
    </Card>
  );

  // CONNECTED STATE — Focused directly on Chart + Holdings (KPIs & Allocation live in Overview Analytics)
  if (binance.connected && !reconnecting) {
    return (
      <View style={styles.stack}>
        {/* Subtle monochrome notice only when session key is missing or offline */}
        {!hasLocalCreds || !isOnline || lastError ? (
          <Card style={{ gap: SPACING.xs + 2 }}>
            {!hasLocalCreds ? (
              <View style={styles.sessionNoticeRow}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, flex: 1, lineHeight: 17 }]}>
                  {Platform.OS === 'web'
                    ? 'Session key cleared on tab close. Showing cached balances.'
                    : 'Local API key not found. Re-enter your read-only key to sync live.'}
                </Text>
                <Pressable
                  onPress={() => {
                    haptics.selection();
                    setReconnecting(true);
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                >
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '600' }]}>
                    Re-enter Key
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {!isOnline ? (
              <View style={styles.sessionNoticeRow}>
                <WifiOff size={14} color={colors.textSecondary} />
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, flex: 1 }]}>
                  Offline — showing last synced balances.
                </Text>
              </View>
            ) : null}

            {lastError ? (
              <Text style={[TYPOGRAPHY.caption, { color: colors.expense }]}>{lastError}</Text>
            ) : null}
          </Card>
        ) : null}

        {/* Focused 30-Day Trend Card */}
        <Card style={{ gap: SPACING.sm }}>
          <View style={styles.connectedTop}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                30-Day Trend
              </Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                Synced {formatRelativeSyncTime(binance.lastSyncedAt)}
              </Text>
            </View>
            <Pressable
              onPress={() => {
                haptics.selection();
                void onRefresh();
              }}
              disabled={!isOnline || isSyncing || !hasLocalCreds}
              accessibilityRole="button"
              accessibilityLabel="Refresh Binance balances"
              style={[
                styles.refreshBtn,
                {
                  backgroundColor: colors.surfaceSubtle,
                  borderColor: colors.border,
                  opacity: !isOnline || !hasLocalCreds ? 0.45 : 1,
                },
              ]}
            >
              {isSyncing ? (
                <ActivityIndicator size="small" color={colors.accent} />
              ) : (
                <RefreshCw size={15} color={colors.textPrimary} />
              )}
            </Pressable>
          </View>

          {historySeries.length >= 2 ? (
            <ScrubLineChart
              data={historySeries}
              currencyCode={baseCurrency}
              hideBalances={masked}
              height={180}
              lineColor={colors.accent}
            />
          ) : (
            <View style={styles.emptyChartHint}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, textAlign: 'center' }]}>
                Refresh while online to populate your 30-day Binance balance curve.
              </Text>
            </View>
          )}
        </Card>

        {/* Holdings List with inline minimal coin sparkline in the middle */}
        <View style={styles.holdingsHeader}>
          <View>
            <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
              Your Binance Holdings ({visibleHoldings.length})
            </Text>
            {hiddenDustCount > 0 ? (
              <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                {hiddenDustCount} small balance{hiddenDustCount === 1 ? '' : 's'} under $1 hidden
              </Text>
            ) : null}
          </View>
          <View style={styles.dustToggle}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Hide &lt; $1</Text>
            <AccentSwitch value={hideDust} onValueChange={onToggleHideDust} />
          </View>
        </View>

        {visibleHoldings.length === 0 ? (
          <Card>
            <EmptyState
              icon="wallet"
              title="No holdings to show"
              description={
                hiddenDustCount > 0
                  ? 'All balances are under $1. Toggle "Hide < $1" off to view dust balances.'
                  : 'No non-zero Spot, Funding, or Simple Earn balances were returned.'
              }
            />
          </Card>
        ) : (
          <Card style={{ paddingVertical: 4, paddingHorizontal: 0 }}>
            <View style={styles.tableHeaderRow}>
              <Text style={[styles.tableHeaderText, { color: colors.textTertiary, flex: 1 }]}>
                ASSET
              </Text>
              <Text style={[styles.tableHeaderText, { color: colors.textTertiary, width: 66, textAlign: 'center' }]}>
                24H
              </Text>
              <Text style={[styles.tableHeaderText, { color: colors.textTertiary, minWidth: 74, textAlign: 'right' }]}>
                VALUE
              </Text>
            </View>
            <Divider style={{ marginHorizontal: SPACING.md }} />
            {visibleHoldings.map((h, idx) => {
              const valueExact = h.valueUsd * usdToBaseMultiplier;
              const sharePct = binance.totalUsd > 0 ? (h.valueUsd / binance.totalUsd) * 100 : 0;
              const isUp = (h.change24hPct ?? 0) >= 0;
              const isStable = Math.abs(h.change24hPct ?? 0) < 0.06;
              const accent = getCoinAccentColor(h.asset);
              const sparkColor = isStable
                ? colors.textTertiary
                : isUp
                  ? colors.income
                  : colors.expense;

              return (
                <React.Fragment key={`${h.wallet}-${h.asset}`}>
                  <Pressable
                    onPress={() => {
                      haptics.selection();
                      onSelectCoin(h.asset);
                    }}
                    style={({ pressed }) => [
                      styles.holdingRow,
                      pressed && { backgroundColor: colors.surfacePressed },
                    ]}
                  >
                    <View style={[styles.coinAvatar, { backgroundColor: accent }]}>
                      <Text style={styles.coinAvatarText}>{h.asset.slice(0, 3)}</Text>
                    </View>

                    <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
                      <View style={styles.holdingTitleRow}>
                        <Text
                          style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, fontWeight: '600' }]}
                          numberOfLines={1}
                        >
                          {h.asset}
                        </Text>
                        <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}>
                          {sharePct >= 0.1 ? `${sharePct.toFixed(1)}%` : '<0.1%'}
                        </Text>
                      </View>
                      <Text
                        style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textSecondary }]}
                        numberOfLines={1}
                      >
                        {masked ? '••••' : `${formatCryptoQuantity(h.total)} ${h.asset}`} ·{' '}
                        {WALLET_LABELS[h.wallet]}
                      </Text>
                    </View>

                    {/* Minimal inline price trend graph in the middle */}
                    <View style={styles.sparklineWrap} pointerEvents="none">
                      <CoinSparkline
                        asset={h.asset}
                        change24hPct={h.change24hPct}
                        quote={quotes[h.asset.toUpperCase()]}
                        color={sparkColor}
                      />
                    </View>

                    <View style={{ alignItems: 'flex-end', gap: 2, minWidth: 74 }}>
                      <Text style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.textPrimary }]}>
                        {formatExactCurrencyAmount(valueExact, baseCurrency, { masked })}
                      </Text>
                      {h.change24hPct !== null ? (
                        <Text
                          style={[
                            TYPOGRAPHY.caption,
                            TABULAR_NUMS,
                            { color: isUp ? colors.income : colors.expense, fontWeight: '600' },
                          ]}
                        >
                          {formatSignedPct(h.change24hPct)}
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                  {idx < visibleHoldings.length - 1 ? <Divider style={{ marginHorizontal: SPACING.md }} /> : null}
                </React.Fragment>
              );
            })}
          </Card>
        )}

        {/* Security & Connection Controls BottomSheet (opened from hero Security button) */}
        <BottomSheet
          visible={securityOpen}
          onClose={() => setSecurityOpen(false)}
          title="Security & Connection"
          subtitle="Read-only Binance API access & key controls"
        >
          <View style={{ gap: SPACING.md, paddingBottom: SPACING.md }}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 19 }]}>
              Your Binance connection is verified as strictly Read-Only. Only Spot, Funding, and Simple Earn balances plus daily snapshots are read. Keys remain encrypted on this device only and are never saved to any server database.
            </Text>
            <View style={styles.actionRow}>
              <Button
                title="Update API Key"
                size="sm"
                variant="secondary"
                onPress={() => {
                  setSecurityOpen(false);
                  setReconnecting(true);
                }}
                style={{ flex: 1 }}
              />
              <Button
                title="Disconnect & Wipe"
                size="sm"
                variant="danger"
                leftElement={<Trash2 size={14} color="#FFFFFF" />}
                onPress={() => {
                  setSecurityOpen(false);
                  setConfirmDisconnect(true);
                }}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </BottomSheet>

        <ConfirmDialog
          visible={confirmDisconnect}
          title="Disconnect Binance?"
          message="This immediately wipes your Binance API key and secret from this device and removes cached Binance balances from your portfolio. You can reconnect anytime."
          confirmLabel="Disconnect & Wipe"
          destructive
          onCancel={() => setConfirmDisconnect(false)}
          onConfirm={() => {
            setConfirmDisconnect(false);
            void onDisconnect();
          }}
        />
      </View>
    );
  }

  // SETUP / CONNECT STATE
  return (
    <View style={styles.stack}>
      {renderSecurityCard()}

      {/* Step-by-step setup guide */}
      <Card style={{ gap: SPACING.sm }}>
        <Pressable
          onPress={() => {
            haptics.selection();
            setGuideOpen((prev) => !prev);
          }}
          style={styles.collapseHeader}
        >
          <View style={{ flex: 1 }}>
            <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
              How to Create a Read-Only Binance API Key
            </Text>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
              Takes about 2 minutes · Free official Binance API
            </Text>
          </View>
          {guideOpen ? (
            <ChevronUp size={18} color={colors.textTertiary} />
          ) : (
            <ChevronDown size={18} color={colors.textTertiary} />
          )}
        </Pressable>

        {guideOpen ? (
          <View style={styles.stepsList}>
            {SETUP_STEPS.map((step, index) => (
              <View key={step.title} style={styles.stepRow}>
                <View style={[styles.stepBadge, { backgroundColor: colors.accentSoft }]}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '700' }]}>
                    {index + 1}
                  </Text>
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                    {step.title}
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 18 }]}>
                    {step.body}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        ) : null}
      </Card>

      {/* Connect Form */}
      <Card style={{ gap: SPACING.md }}>
        <View style={{ gap: 2 }}>
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
            {reconnecting ? 'Update Read-Only Binance Key' : 'Connect Your Binance Account'}
          </Text>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
            Internet connection required to verify permissions and fetch your Spot, Funding, and Simple Earn balances.
          </Text>
        </View>

        {!isOnline ? (
          <View style={[styles.inlineNotice, { backgroundColor: colors.warningSoft, borderColor: colors.warning }]}>
            <WifiOff size={15} color={colors.warning} />
            <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, flex: 1 }]}>
              You are offline. Connect to the internet to verify your Binance read-only API key.
            </Text>
          </View>
        ) : null}

        <InputField
          label="Binance API Key (Read-Only)"
          value={apiKey}
          onChangeText={setApiKey}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="Paste your Binance API Key"
        />

        <InputField
          label="Binance Secret Key"
          value={apiSecret}
          onChangeText={setApiSecret}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry={!showSecret}
          placeholder="Paste your Binance Secret Key"
          rightElement={
            <Pressable
              onPress={() => setShowSecret((prev) => !prev)}
              hitSlop={8}
              accessibilityLabel={showSecret ? 'Hide secret key' : 'Show secret key'}
            >
              {showSecret ? (
                <EyeOff size={17} color={colors.textTertiary} />
              ) : (
                <Eye size={17} color={colors.textTertiary} />
              )}
            </Pressable>
          }
        />

        {localError || lastError ? (
          <View
            style={[
              styles.inlineNotice,
              { backgroundColor: colors.expenseSoft, borderColor: colors.expense },
            ]}
          >
            <AlertTriangle size={15} color={colors.expense} style={{ marginTop: 1 }} />
            <Text style={[TYPOGRAPHY.caption, { color: colors.expense, flex: 1, lineHeight: 18 }]}>
              {localError || lastError}
            </Text>
          </View>
        ) : null}

        <View style={styles.actionRow}>
          {reconnecting ? (
            <Button
              title="Cancel"
              variant="secondary"
              onPress={() => {
                setReconnecting(false);
                setLocalError(null);
              }}
            />
          ) : null}
          <Button
            title="Verify Read-Only & Connect"
            fullWidth={!reconnecting}
            style={reconnecting ? { flex: 1 } : undefined}
            loading={isSyncing}
            disabled={!isOnline || isSyncing}
            leftElement={<ShieldCheck size={16} color={colors.onAccent} />}
            onPress={() => void handleConnectSubmit()}
          />
        </View>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: SPACING.md,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  iconPill: {
    width: 36,
    height: 36,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  securityPoints: {
    gap: SPACING.sm,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.xs + 2,
  },
  collapseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  stepsList: {
    gap: SPACING.sm + 2,
    paddingTop: SPACING.xs,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  stepBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  inlineNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
    padding: SPACING.sm,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  connectedTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  refreshBtn: {
    width: 40,
    height: 40,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  walletColumns: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  walletCol: {
    flex: 1,
    gap: 2,
  },
  walletDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
    marginHorizontal: SPACING.sm,
  },
  sessionNoticeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  emptyChartHint: {
    paddingVertical: SPACING.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  allocHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sparklineWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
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
  holdingsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  dustToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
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
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  allocRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  allocLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
  },
  allocDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  allocRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
});
