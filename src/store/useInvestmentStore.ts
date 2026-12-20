import { create } from 'zustand';
import {
  DEFAULT_INVESTMENT_PREFERENCES,
  EMPTY_BINANCE_SNAPSHOT,
  deleteManualInvestmentDb,
  loadInvestmentsState,
  saveBinanceSnapshotDb,
  saveInvestmentPreferencesDb,
  saveMarketQuotesDb,
  saveWatchlistDb,
  upsertInvestmentSnapshotDb,
  upsertManualInvestmentDb,
} from '@/db/investmentsDb';
import { recalculateAccountBalance } from '@/db/ledger';
import {
  type BinanceCredentials,
  clearBinanceCredentials,
  loadBinanceCredentials,
  saveBinanceCredentials,
} from '@/services/investments/binanceCredentials';
import { verifyAndSyncBinanceAccount } from '@/services/investments/binanceApi';
import { getCoinDisplayName, getDefaultPairForSymbol } from '@/services/investments/cryptoCatalog';
import { buildDemoInvestmentsData } from '@/services/investments/demoSeed';
import { fetchCoinQuotes } from '@/services/investments/marketApi';
import {
  computePortfolioSummary,
  computeWeightedAveragePrice,
  majorToMinor,
  minorToUsd,
  usdToBaseMinor,
} from '@/services/investments/portfolioEngine';
import { useFinanceStore } from '@/store/useFinanceStore';
import type {
  BinanceSyncSnapshot,
  BuyMoreCryptoInput,
  CoinMarketQuote,
  CreateManualInvestmentInput,
  InvestmentAccountMode,
  InvestmentPreferences,
  InvestmentSnapshot,
  ManualInvestment,
  SellManualInvestmentInput,
  SellResult,
  WatchlistCoin,
} from '@/types/investments';
import { generateId } from '@/utils/id';
import { convertMinorAmount, resolveExchangeRate } from '@/utils/money';

export interface InvestmentStoreState {
  isHydrated: boolean;
  isRefreshingQuotes: boolean;
  isSyncingBinance: boolean;
  hasLocalBinanceCreds: boolean;
  lastQuoteError: string | null;
  lastBinanceError: string | null;

  investments: ManualInvestment[];
  snapshots: InvestmentSnapshot[];
  watchlist: WatchlistCoin[];
  quotes: Record<string, CoinMarketQuote>;
  binance: BinanceSyncSnapshot;
  preferences: InvestmentPreferences;

  hydrate: () => Promise<void>;
  refreshQuotes: () => Promise<void>;

  addToWatchlist: (symbol: string, name?: string, pair?: string) => Promise<void>;
  removeFromWatchlist: (symbol: string) => Promise<void>;

  addManualInvestment: (input: CreateManualInvestmentInput) => Promise<ManualInvestment>;
  buyMoreCrypto: (input: BuyMoreCryptoInput) => Promise<ManualInvestment | null>;
  updateManualInvestment: (
    id: string,
    patch: Partial<Omit<ManualInvestment, 'id' | 'createdAt'>>,
  ) => Promise<void>;
  updateInvestmentValue: (id: string, nextValueMinor: number) => Promise<void>;
  sellManualInvestment: (input: SellManualInvestmentInput) => Promise<SellResult>;
  deleteManualInvestment: (id: string) => Promise<void>;

  connectBinance: (creds: BinanceCredentials) => Promise<BinanceSyncSnapshot>;
  refreshBinance: () => Promise<BinanceSyncSnapshot | null>;
  disconnectBinance: () => Promise<void>;

  linkInvestmentAccount: (mode: InvestmentAccountMode, accountId: string | null) => Promise<void>;
  getAccountInvestmentMode: (accountId: string) => InvestmentAccountMode | null;
  setPreferences: (patch: Partial<InvestmentPreferences>) => Promise<void>;
  syncInvestmentCards: () => Promise<void>;
  loadDemoInvestments: () => Promise<{ manualAccountId: string; automatedAccountId: string }>;
}

let hydratePromise: Promise<void> | null = null;

function todayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

async function recordCashMovement(params: {
  direction: 'buy' | 'sell';
  cashAccountId: string;
  investmentAccountId: string | null;
  amountUsdOrCurrencyMinor: number;
  amountCurrency: string;
  label: string;
}): Promise<void> {
  const {
    direction,
    cashAccountId,
    investmentAccountId,
    amountUsdOrCurrencyMinor,
    amountCurrency,
    label,
  } = params;
  if (amountUsdOrCurrencyMinor <= 0) return;

  const finance = useFinanceStore.getState();
  const cashAcc = finance.accounts.find(
    (a) => a.id === cashAccountId && !a.deletedAt && !a.isArchived,
  );
  if (!cashAcc) return;

  const invAcc = investmentAccountId
    ? finance.accounts.find((a) => a.id === investmentAccountId && !a.deletedAt && !a.isArchived)
    : undefined;

  const srcCurrency = amountCurrency.toUpperCase();
  const cashCurrency = cashAcc.currencyCode.toUpperCase();
  let cashMinor = amountUsdOrCurrencyMinor;
  if (srcCurrency !== cashCurrency) {
    const rate = resolveExchangeRate(srcCurrency, cashCurrency, finance.exchangeRates);
    const conv = convertMinorAmount(amountUsdOrCurrencyMinor, srcCurrency, cashCurrency, rate?.rate);
    if (conv !== null && conv > 0) cashMinor = conv;
  }

  const nowIso = new Date().toISOString();

  if (invAcc && invAcc.id !== cashAcc.id) {
    const invCurrency = invAcc.currencyCode.toUpperCase();
    let invMinor = amountUsdOrCurrencyMinor;
    if (srcCurrency !== invCurrency) {
      const rate = resolveExchangeRate(srcCurrency, invCurrency, finance.exchangeRates);
      const conv = convertMinorAmount(amountUsdOrCurrencyMinor, srcCurrency, invCurrency, rate?.rate);
      if (conv !== null && conv > 0) invMinor = conv;
    }

    if (direction === 'buy') {
      await finance.addTransaction({
        type: 'transfer',
        amountMinor: cashMinor,
        currencyCode: cashAcc.currencyCode,
        accountId: cashAcc.id,
        toAccountId: invAcc.id,
        toAmountMinor: invMinor,
        toCurrencyCode: invAcc.currencyCode,
        merchant: label,
        notes: 'Manual investment purchase',
        occurredAt: nowIso,
      });
    } else {
      await finance.addTransaction({
        type: 'transfer',
        amountMinor: invMinor,
        currencyCode: invAcc.currencyCode,
        accountId: invAcc.id,
        toAccountId: cashAcc.id,
        toAmountMinor: cashMinor,
        toCurrencyCode: cashAcc.currencyCode,
        merchant: label,
        notes: 'Manual investment sale proceeds',
        occurredAt: nowIso,
      });
    }
    return;
  }

  // Fallback when no linked manual investment card exists yet
  await finance.addTransaction({
    type: 'adjustment',
    amountMinor: cashMinor,
    adjustmentSign: direction === 'sell' ? 1 : -1,
    currencyCode: cashAcc.currencyCode,
    accountId: cashAcc.id,
    merchant: label,
    notes: direction === 'sell' ? 'Manual investment sale proceeds' : 'Manual investment purchase',
    occurredAt: nowIso,
  });
}

export const useInvestmentStore = create<InvestmentStoreState>((set, get) => ({
  isHydrated: false,
  isRefreshingQuotes: false,
  isSyncingBinance: false,
  hasLocalBinanceCreds: false,
  lastQuoteError: null,
  lastBinanceError: null,

  investments: [],
  snapshots: [],
  watchlist: [],
  quotes: {},
  binance: { ...EMPTY_BINANCE_SNAPSHOT },
  preferences: { ...DEFAULT_INVESTMENT_PREFERENCES },

  hydrate: async () => {
    if (get().isHydrated) return;
    if (hydratePromise) return hydratePromise;
    hydratePromise = (async () => {
      try {
        const [persisted, creds] = await Promise.all([
          loadInvestmentsState(),
          loadBinanceCredentials(),
        ]);
        set({
          investments: persisted.investments,
          snapshots: persisted.snapshots,
          watchlist: persisted.watchlist,
          quotes: persisted.quotes,
          binance: persisted.binance,
          preferences: persisted.preferences,
          hasLocalBinanceCreds: Boolean(creds),
          isHydrated: true,
        });
      } catch {
        set({ isHydrated: true });
      } finally {
        hydratePromise = null;
      }
    })();
    return hydratePromise;
  },

  refreshQuotes: async () => {
    const state = get();
    if (state.isRefreshingQuotes) return;

    const symbols = new Set<string>();
    for (const coin of state.watchlist) {
      symbols.add(coin.symbol.toUpperCase());
    }
    for (const item of state.investments) {
      if (item.mode === 'crypto_holding' && item.symbol) {
        symbols.add(item.symbol.toUpperCase());
      }
    }
    if (symbols.size === 0) return;

    set({ isRefreshingQuotes: true, lastQuoteError: null });
    try {
      const fresh = await fetchCoinQuotes(Array.from(symbols));
      const mergedQuotes = { ...get().quotes, ...fresh };

      const updatedInvestments = get().investments.map((item) => {
        if (item.mode === 'crypto_holding' && item.symbol && item.quantity != null) {
          const q = mergedQuotes[item.symbol.toUpperCase()];
          if (q && Number.isFinite(q.priceUsd) && q.priceUsd > 0) {
            const nextMinor = majorToMinor(item.quantity * q.priceUsd, 'USD');
            if (nextMinor !== item.currentValueMinor) {
              const updated = { ...item, currentValueMinor: nextMinor };
              void upsertManualInvestmentDb(updated);
              return updated;
            }
          }
        }
        return item;
      });

      await saveMarketQuotesDb(mergedQuotes);
      set({
        quotes: mergedQuotes,
        investments: updatedInvestments,
        isRefreshingQuotes: false,
        lastQuoteError: null,
      });

      await get().syncInvestmentCards();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not fetch live market data.';
      set({ isRefreshingQuotes: false, lastQuoteError: message });
    }
  },

  addToWatchlist: async (symbol, name, pair) => {
    const cleanSymbol = symbol.trim().toUpperCase();
    if (!cleanSymbol) return;
    const current = get().watchlist;
    if (current.some((c) => c.symbol.toUpperCase() === cleanSymbol)) return;

    const nextCoin: WatchlistCoin = {
      symbol: cleanSymbol,
      name: name?.trim() || getCoinDisplayName(cleanSymbol),
      pair: pair?.trim().toUpperCase() || getDefaultPairForSymbol(cleanSymbol),
      addedAt: new Date().toISOString(),
      sortOrder: current.length,
    };
    const next = [...current, nextCoin];
    set({ watchlist: next });
    await saveWatchlistDb(next);

    try {
      const fresh = await fetchCoinQuotes([cleanSymbol]);
      if (Object.keys(fresh).length > 0) {
        const merged = { ...get().quotes, ...fresh };
        set({ quotes: merged });
        await saveMarketQuotesDb(merged);
      }
    } catch {
      // Offline — coin stays in watchlist and will refresh once online
    }
  },

  removeFromWatchlist: async (symbol) => {
    const cleanSymbol = symbol.trim().toUpperCase();
    const next = get()
      .watchlist.filter((c) => c.symbol.toUpperCase() !== cleanSymbol)
      .map((c, idx) => ({ ...c, sortOrder: idx }));
    set({ watchlist: next });
    await saveWatchlistDb(next);
  },

  addManualInvestment: async (input) => {
    const nowIso = new Date().toISOString();
    const isCrypto = input.mode === 'crypto_holding';
    const symbol = isCrypto && input.symbol ? input.symbol.trim().toUpperCase() : null;
    const quantity = isCrypto && input.quantity != null ? input.quantity : null;
    const currencyCode = isCrypto ? 'USD' : (input.currencyCode ?? 'USD').toUpperCase();

    // If user already holds this crypto symbol, merge via weighted-average Buy More!
    if (isCrypto && symbol && quantity != null && quantity > 0) {
      const existingSameCoin = get().investments.find(
        (i) => i.mode === 'crypto_holding' && i.symbol?.toUpperCase() === symbol,
      );
      if (existingSameCoin) {
        const buyPrice =
          input.avgBuyPriceUsd && input.avgBuyPriceUsd > 0
            ? input.avgBuyPriceUsd
            : get().quotes[symbol]?.priceUsd ?? existingSameCoin.avgBuyPriceUsd ?? 0;
        const merged = await get().buyMoreCrypto({
          investmentId: existingSameCoin.id,
          addedQuantity: quantity,
          buyPriceUsd: buyPrice,
          deductAccountId: input.deductAccountId ?? null,
        });
        if (merged) return merged;
      }
    }

    // Fetch missing crypto quote before recording cash deduction so spendMinor is accurate
    let liveQuotePriceUsd = isCrypto && symbol ? (get().quotes[symbol]?.priceUsd ?? 0) : 0;
    if (isCrypto && symbol && liveQuotePriceUsd <= 0) {
      try {
        const fresh = await fetchCoinQuotes([symbol]);
        if (fresh[symbol] && fresh[symbol].priceUsd > 0) {
          liveQuotePriceUsd = fresh[symbol].priceUsd;
          const merged = { ...get().quotes, ...fresh };
          await saveMarketQuotesDb(merged);
          set({ quotes: merged });
        }
      } catch {
        // Offline — fallback to avgBuyPriceUsd or 0
      }
    }

    let currentValueMinor = input.currentValueMinor ?? 0;
    if (isCrypto && symbol && quantity != null) {
      if (liveQuotePriceUsd > 0) {
        currentValueMinor = majorToMinor(quantity * liveQuotePriceUsd, 'USD');
      } else if (input.avgBuyPriceUsd != null && input.avgBuyPriceUsd > 0) {
        currentValueMinor = majorToMinor(quantity * input.avgBuyPriceUsd, 'USD');
      }
    }

    const item: ManualInvestment = {
      id: generateId(),
      mode: input.mode,
      name: input.name.trim(),
      platform: input.platform.trim() || (isCrypto ? 'Wallet' : 'Manual'),
      assetClass: isCrypto ? 'crypto' : input.assetClass,
      symbol,
      quantity,
      avgBuyPriceUsd: isCrypto ? (input.avgBuyPriceUsd ?? null) : null,
      currencyCode,
      currentValueMinor,
      costBasisMinor: input.costBasisMinor ?? null,
      notes: input.notes?.trim() ? input.notes.trim() : null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await upsertManualInvestmentDb(item);
    set((s) => ({ investments: [item, ...s.investments] }));

    // Optional: deduct purchase amount from a Cash/Bank card
    if (input.deductAccountId) {
      const spendMinor = isCrypto
        ? input.avgBuyPriceUsd && quantity
          ? majorToMinor(quantity * input.avgBuyPriceUsd, 'USD')
          : currentValueMinor
        : input.costBasisMinor ?? currentValueMinor;
      await recordCashMovement({
        direction: 'buy',
        cashAccountId: input.deductAccountId,
        investmentAccountId: get().preferences.manualAccountId,
        amountUsdOrCurrencyMinor: spendMinor,
        amountCurrency: currencyCode,
        label: isCrypto && symbol ? `Bought ${symbol}` : `Invested in ${item.name}`,
      });
    }

    await recordManualSnapshot(get, set);
    await get().syncInvestmentCards();
    return item;
  },

  buyMoreCrypto: async (input) => {
    const existing = get().investments.find((i) => i.id === input.investmentId);
    if (!existing || existing.mode !== 'crypto_holding' || !existing.symbol) return null;
    if (!Number.isFinite(input.addedQuantity) || input.addedQuantity <= 0) return null;

    const currentQty = existing.quantity ?? 0;
    const nextQty = currentQty + input.addedQuantity;
    const nextAvg =
      input.buyPriceUsd > 0
        ? computeWeightedAveragePrice(
            currentQty,
            existing.avgBuyPriceUsd,
            input.addedQuantity,
            input.buyPriceUsd,
          )
        : existing.avgBuyPriceUsd;

    const quote = get().quotes[existing.symbol.toUpperCase()];
    const unitPrice = quote?.priceUsd ?? (input.buyPriceUsd > 0 ? input.buyPriceUsd : nextAvg ?? 0);
    const nextValueMinor = unitPrice > 0 ? majorToMinor(nextQty * unitPrice, 'USD') : existing.currentValueMinor;

    const updated: ManualInvestment = {
      ...existing,
      quantity: nextQty,
      avgBuyPriceUsd: nextAvg,
      currentValueMinor: nextValueMinor,
      updatedAt: new Date().toISOString(),
    };

    await upsertManualInvestmentDb(updated);
    set((s) => ({
      investments: s.investments.map((i) => (i.id === existing.id ? updated : i)),
    }));

    if (input.deductAccountId) {
      const spendUsd = input.addedQuantity * (input.buyPriceUsd > 0 ? input.buyPriceUsd : unitPrice);
      await recordCashMovement({
        direction: 'buy',
        cashAccountId: input.deductAccountId,
        investmentAccountId: get().preferences.manualAccountId,
        amountUsdOrCurrencyMinor: majorToMinor(spendUsd, 'USD'),
        amountCurrency: 'USD',
        label: `Bought ${existing.symbol}`,
      });
    }

    await recordManualSnapshot(get, set);
    await get().syncInvestmentCards();
    return updated;
  },

  updateManualInvestment: async (id, patch) => {
    const existing = get().investments.find((i) => i.id === id);
    if (!existing) return;
    const nowIso = new Date().toISOString();
    const updated: ManualInvestment = {
      ...existing,
      ...patch,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: nowIso,
    };

    if (updated.mode === 'crypto_holding' && updated.symbol && updated.quantity != null) {
      const quote = get().quotes[updated.symbol.toUpperCase()];
      if (quote && quote.priceUsd > 0) {
        updated.currentValueMinor = majorToMinor(updated.quantity * quote.priceUsd, 'USD');
      }
    }

    await upsertManualInvestmentDb(updated);
    set((s) => ({
      investments: s.investments.map((i) => (i.id === id ? updated : i)),
    }));

    await recordManualSnapshot(get, set);
    await get().syncInvestmentCards();
  },

  updateInvestmentValue: async (id, nextValueMinor) => {
    const existing = get().investments.find((i) => i.id === id);
    if (!existing) return;
    const nowIso = new Date().toISOString();
    const updated: ManualInvestment = {
      ...existing,
      currentValueMinor: Math.max(0, Math.round(nextValueMinor)),
      updatedAt: nowIso,
    };
    await upsertManualInvestmentDb(updated);

    const finance = useFinanceStore.getState();
    const itemSnapshot: InvestmentSnapshot = {
      id: generateId(),
      source: 'manual',
      investmentId: id,
      dateKey: todayDateKey(),
      valueUsd: minorToUsd(updated.currentValueMinor, updated.currencyCode, finance.exchangeRates),
      createdAt: nowIso,
    };
    await upsertInvestmentSnapshotDb(itemSnapshot);

    set((s) => ({
      investments: s.investments.map((i) => (i.id === id ? updated : i)),
      snapshots: mergeSnapshotList(s.snapshots, itemSnapshot),
    }));

    await recordManualSnapshot(get, set);
    await get().syncInvestmentCards();
  },

  sellManualInvestment: async (input) => {
    const existing = get().investments.find((i) => i.id === input.investmentId);
    if (!existing) {
      throw new Error('Investment holding not found.');
    }

    const finance = useFinanceStore.getState();
    const baseCurrency = finance.settings.baseCurrency;
    const nowIso = new Date().toISOString();

    if (existing.mode === 'crypto_holding' && existing.symbol && existing.quantity != null) {
      const ownedQty = existing.quantity;
      const qtyToSell = input.sellAll
        ? ownedQty
        : Math.min(ownedQty, Math.max(0, input.quantitySold ?? 0));
      if (qtyToSell <= 0) {
        throw new Error('Enter a valid quantity to sell.');
      }

      const livePrice = get().quotes[existing.symbol.toUpperCase()]?.priceUsd ?? 0;
      const unitPriceUsd =
        input.sellPriceUsd != null && input.sellPriceUsd > 0 ? input.sellPriceUsd : livePrice;
      if (unitPriceUsd <= 0) {
        throw new Error('Enter a valid sale price in USD.');
      }

      const proceedsUsd = qtyToSell * unitPriceUsd;
      const proceedsUsdMinor = majorToMinor(proceedsUsd, 'USD');
      const proceedsBaseMinor = usdToBaseMinor(
        proceedsUsd,
        baseCurrency,
        finance.exchangeRates,
      ).minor;

      const realizedGainBaseMinor =
        existing.avgBuyPriceUsd != null && existing.avgBuyPriceUsd > 0
          ? usdToBaseMinor(
              (unitPriceUsd - existing.avgBuyPriceUsd) * qtyToSell,
              baseCurrency,
              finance.exchangeRates,
            ).minor
          : null;

      const remainingQty = Math.max(0, ownedQty - qtyToSell);
      const closedPosition = input.sellAll || remainingQty <= 1e-8;

      if (closedPosition) {
        await deleteManualInvestmentDb(existing.id);
        set((s) => ({
          investments: s.investments.filter((i) => i.id !== existing.id),
          snapshots: s.snapshots.filter((snap) => snap.investmentId !== existing.id),
        }));
      } else {
        const nextValUsd = remainingQty * (livePrice > 0 ? livePrice : unitPriceUsd);
        const updated: ManualInvestment = {
          ...existing,
          quantity: remainingQty,
          currentValueMinor: majorToMinor(nextValUsd, 'USD'),
          updatedAt: nowIso,
        };
        await upsertManualInvestmentDb(updated);
        set((s) => ({
          investments: s.investments.map((i) => (i.id === existing.id ? updated : i)),
        }));
      }

      if (input.depositAccountId) {
        await recordCashMovement({
          direction: 'sell',
          cashAccountId: input.depositAccountId,
          investmentAccountId: get().preferences.manualAccountId,
          amountUsdOrCurrencyMinor: proceedsUsdMinor,
          amountCurrency: 'USD',
          label: `Sold ${existing.symbol}`,
        });
      }

      await recordManualSnapshot(get, set);
      await get().syncInvestmentCards();
      return { proceedsBaseMinor, realizedGainBaseMinor, closedPosition };
    }

    // Platform balance sale / withdrawal
    const ownedMinor = existing.currentValueMinor;
    const proceedsMinor = input.sellAll
      ? ownedMinor
      : Math.max(0, Math.round(input.proceedsMinor ?? 0));
    if (proceedsMinor <= 0) {
      throw new Error('Enter a valid amount to sell or withdraw.');
    }

    const itemCurrency = existing.currencyCode.toUpperCase();
    const rateToBase = resolveExchangeRate(itemCurrency, baseCurrency, finance.exchangeRates);
    const proceedsBaseMinor =
      itemCurrency === baseCurrency.toUpperCase()
        ? proceedsMinor
        : (convertMinorAmount(proceedsMinor, itemCurrency, baseCurrency, rateToBase?.rate) ??
          proceedsMinor);

    const closedPosition = input.sellAll || proceedsMinor >= ownedMinor;
    let realizedGainBaseMinor: number | null = null;
    if (existing.costBasisMinor != null && existing.costBasisMinor > 0 && ownedMinor > 0) {
      const soldRatio = closedPosition ? 1 : Math.min(1, proceedsMinor / ownedMinor);
      const soldCostMinor = Math.round(existing.costBasisMinor * soldRatio);
      const gainInItem = proceedsMinor - soldCostMinor;
      realizedGainBaseMinor =
        itemCurrency === baseCurrency.toUpperCase()
          ? gainInItem
          : (convertMinorAmount(gainInItem, itemCurrency, baseCurrency, rateToBase?.rate) ??
            gainInItem);
    }

    if (closedPosition) {
      await deleteManualInvestmentDb(existing.id);
      set((s) => ({
        investments: s.investments.filter((i) => i.id !== existing.id),
        snapshots: s.snapshots.filter((snap) => snap.investmentId !== existing.id),
      }));
    } else {
      const remainingMinor = Math.max(0, ownedMinor - proceedsMinor);
      const remainingCost =
        existing.costBasisMinor != null && ownedMinor > 0
          ? Math.max(0, Math.round(existing.costBasisMinor * (remainingMinor / ownedMinor)))
          : existing.costBasisMinor;
      const updated: ManualInvestment = {
        ...existing,
        currentValueMinor: remainingMinor,
        costBasisMinor: remainingCost,
        updatedAt: nowIso,
      };
      await upsertManualInvestmentDb(updated);
      set((s) => ({
        investments: s.investments.map((i) => (i.id === existing.id ? updated : i)),
      }));
    }

    if (input.depositAccountId) {
      await recordCashMovement({
        direction: 'sell',
        cashAccountId: input.depositAccountId,
        investmentAccountId: get().preferences.manualAccountId,
        amountUsdOrCurrencyMinor: proceedsMinor,
        amountCurrency: itemCurrency,
        label: `Sold ${existing.name}`,
      });
    }

    await recordManualSnapshot(get, set);
    await get().syncInvestmentCards();
    return { proceedsBaseMinor, realizedGainBaseMinor, closedPosition };
  },

  deleteManualInvestment: async (id) => {
    await deleteManualInvestmentDb(id);
    set((s) => ({
      investments: s.investments.filter((i) => i.id !== id),
      snapshots: s.snapshots.filter((snap) => snap.investmentId !== id),
    }));
    await recordManualSnapshot(get, set);
    await get().syncInvestmentCards();
  },

  connectBinance: async (creds) => {
    set({ isSyncingBinance: true, lastBinanceError: null });
    try {
      const snapshot = await verifyAndSyncBinanceAccount(creds);
      await saveBinanceCredentials(creds);
      await saveBinanceSnapshotDb(snapshot);

      set({
        binance: snapshot,
        hasLocalBinanceCreds: true,
        isSyncingBinance: false,
        lastBinanceError: null,
      });

      await get().syncInvestmentCards();
      return snapshot;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to connect Binance account.';
      set({ isSyncingBinance: false, lastBinanceError: message });
      throw err;
    }
  },

  refreshBinance: async () => {
    if (get().isSyncingBinance) return null;
    const creds = await loadBinanceCredentials();
    if (!creds) {
      set({
        hasLocalBinanceCreds: false,
        lastBinanceError:
          'No Binance API key found on this device. Re-enter your read-only key to sync.',
      });
      return null;
    }

    set({ isSyncingBinance: true, lastBinanceError: null });
    try {
      const snapshot = await verifyAndSyncBinanceAccount(creds);
      await saveBinanceSnapshotDb(snapshot);
      set({
        binance: snapshot,
        hasLocalBinanceCreds: true,
        isSyncingBinance: false,
        lastBinanceError: null,
      });
      await get().syncInvestmentCards();
      return snapshot;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not refresh Binance balances.';
      set({ isSyncingBinance: false, lastBinanceError: message });
      return null;
    }
  },

  disconnectBinance: async () => {
    await clearBinanceCredentials();
    const empty = { ...EMPTY_BINANCE_SNAPSHOT };
    await saveBinanceSnapshotDb(empty);
    set({
      binance: empty,
      hasLocalBinanceCreds: false,
      lastBinanceError: null,
    });
    await get().syncInvestmentCards();
  },

  linkInvestmentAccount: async (mode, accountId) => {
    const patch: Partial<InvestmentPreferences> =
      mode === 'manual' ? { manualAccountId: accountId } : { automatedAccountId: accountId };
    const next: InvestmentPreferences = { ...get().preferences, ...patch };
    set({ preferences: next });
    await saveInvestmentPreferencesDb(next);
    await get().syncInvestmentCards();
  },

  getAccountInvestmentMode: (accountId) => {
    const prefs = get().preferences;
    if (prefs.manualAccountId && prefs.manualAccountId === accountId) return 'manual';
    if (prefs.automatedAccountId && prefs.automatedAccountId === accountId) return 'automated';
    return null;
  },

  setPreferences: async (patch) => {
    const next: InvestmentPreferences = { ...get().preferences, ...patch };
    set({ preferences: next });
    await saveInvestmentPreferencesDb(next);
    await get().syncInvestmentCards();
  },

  syncInvestmentCards: async () => {
    const state = get();
    const finance = useFinanceStore.getState();
    if (!finance.isHydrated) return;

    const syncSingleCard = async (accountId: string | null, mode: InvestmentAccountMode) => {
      if (!accountId) return;
      const existing = finance.accounts.find(
        (a) => a.id === accountId && !a.deletedAt && !a.isArchived,
      );
      if (!existing) return;

      const cardCurrency = existing.currencyCode.toUpperCase();
      let targetMinor = 0;

      if (mode === 'manual') {
        const manualSummary = computePortfolioSummary({
          investments: state.investments,
          quotes: state.quotes,
          binance: EMPTY_BINANCE_SNAPSHOT,
          snapshots: state.snapshots,
          baseCurrency: cardCurrency,
          exchangeRates: finance.exchangeRates,
        });
        targetMinor = Math.max(0, Math.round(manualSummary.manualBaseMinor));
      } else {
        targetMinor = state.binance.connected
          ? Math.max(
              0,
              Math.round(
                usdToBaseMinor(state.binance.totalUsd, cardCurrency, finance.exchangeRates).minor,
              ),
            )
          : 0;
      }

      if (existing.currentBalanceMinor === targetMinor) return;

      const txDelta = recalculateAccountBalance(
        { ...existing, openingBalanceMinor: 0 },
        finance.transactions,
      );
      const nextOpeningMinor = targetMinor - txDelta;
      await finance.updateAccount(existing.id, {
        openingBalanceMinor: nextOpeningMinor,
      });
    };

    try {
      await syncSingleCard(state.preferences.manualAccountId, 'manual');
      await syncSingleCard(state.preferences.automatedAccountId, 'automated');
    } catch {
      // Never block investment actions if finance store update fails
    }
  },

  loadDemoInvestments: async () => {
    const demo = buildDemoInvestmentsData();
    const finance = useFinanceStore.getState();
    const baseCurrency = finance.settings.baseCurrency || 'USD';

    // Persist demo items, snapshots, watchlist, quotes, and Binance snapshot
    for (const item of demo.investments) {
      await upsertManualInvestmentDb(item);
    }
    for (const snap of demo.snapshots) {
      await upsertInvestmentSnapshotDb(snap);
    }
    await Promise.all([
      saveWatchlistDb(demo.watchlist),
      saveMarketQuotesDb(demo.quotes),
      saveBinanceSnapshotDb(demo.binance),
    ]);

    // Ensure both Manual and Automated Investment cards exist in Accounts / Overview
    const activeAccounts = finance.accounts.filter((a) => !a.deletedAt && !a.isArchived);
    let manualAccountId = get().preferences.manualAccountId;
    if (!manualAccountId || !activeAccounts.some((a) => a.id === manualAccountId)) {
      const created = await finance.addAccount({
        name: 'Manual Investments',
        type: 'investment',
        currencyCode: baseCurrency,
        openingBalanceMinor: 0,
        icon: 'trending-up',
        cardStyle: 'amethyst:orbit',
        includeInNetWorth: true,
        notes: 'Demo manual investments portfolio',
      });
      manualAccountId = created.id;
    }

    let automatedAccountId = get().preferences.automatedAccountId;
    if (!automatedAccountId || !activeAccounts.some((a) => a.id === automatedAccountId)) {
      const created = await finance.addAccount({
        name: 'Automated Investments',
        type: 'investment',
        currencyCode: baseCurrency,
        openingBalanceMinor: 0,
        icon: 'trending-up',
        cardStyle: 'obsidian:circuit',
        includeInNetWorth: true,
        notes: 'Demo automated Binance portfolio',
      });
      automatedAccountId = created.id;
    }

    const nextPrefs: InvestmentPreferences = {
      ...get().preferences,
      manualAccountId,
      automatedAccountId,
    };
    await saveInvestmentPreferencesDb(nextPrefs);

    set({
      investments: demo.investments,
      snapshots: demo.snapshots,
      watchlist: demo.watchlist,
      quotes: demo.quotes,
      binance: demo.binance,
      preferences: nextPrefs,
      isHydrated: true,
      lastQuoteError: null,
      lastBinanceError: null,
    });

    await get().syncInvestmentCards();
    return { manualAccountId, automatedAccountId };
  },
}));

function mergeSnapshotList(
  list: readonly InvestmentSnapshot[],
  next: InvestmentSnapshot,
): InvestmentSnapshot[] {
  const filtered = list.filter(
    (s) =>
      !(
        s.source === next.source &&
        s.investmentId === next.investmentId &&
        s.dateKey === next.dateKey
      ),
  );
  filtered.push(next);
  filtered.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  return filtered;
}

async function recordManualSnapshot(
  get: () => InvestmentStoreState,
  set: (
    partial:
      | Partial<InvestmentStoreState>
      | ((state: InvestmentStoreState) => Partial<InvestmentStoreState>),
  ) => void,
): Promise<void> {
  const state = get();
  const finance = useFinanceStore.getState();
  const manualSummary = computePortfolioSummary({
    investments: state.investments,
    quotes: state.quotes,
    binance: EMPTY_BINANCE_SNAPSHOT,
    snapshots: state.snapshots,
    baseCurrency: finance.settings.baseCurrency,
    exchangeRates: finance.exchangeRates,
  });

  const today = todayDateKey();
  if (state.investments.length === 0) {
    const hasToday = state.snapshots.some(
      (s) => s.source === 'portfolio' && s.investmentId === null && s.dateKey === today,
    );
    if (!hasToday) return;
  }

  const snap: InvestmentSnapshot = {
    id: generateId(),
    source: 'portfolio',
    investmentId: null,
    dateKey: today,
    valueUsd: state.investments.length === 0 ? 0 : manualSummary.totalUsd,
    createdAt: new Date().toISOString(),
  };
  await upsertInvestmentSnapshotDb(snap);
  set((s) => ({ snapshots: mergeSnapshotList(s.snapshots, snap) }));
}
