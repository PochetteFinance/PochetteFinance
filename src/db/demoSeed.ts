import type {
  Account,
  Budget,
  ExchangeRate,
  GoalContribution,
  RecurringRule,
  SavingsGoal,
  Transaction,
  Vehicle,
} from '@/types/domain';
import { convertMinorAmount } from '@/utils/money';
import { toDateKey } from '@/utils/date';
import {
  buildDefaultCategories,
  buildDefaultSettings,
  type DatabaseSnapshot,
} from './database';
import { recalculateAllAccountBalances } from './ledger';
import { computeSyncedMonthlyReports } from '@/services/reports/monthlyReportEngine';

/**
 * Explicit demonstration rate used ONLY inside isolated Demo Mode.
 * Production mode NEVER hardcodes or assumes any USD/LBP exchange rate.
 */
export const DEMO_USD_TO_LBP_RATE = 89_500;

function daysAgoIso(now: Date, daysAgo: number, hour = 13, minute = 15): string {
  const d = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - daysAgo,
    hour,
    minute,
    0,
    0,
  );
  return d.toISOString();
}

function daysFromNowKey(now: Date, daysDelta: number): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysDelta);
  return toDateKey(d);
}

/**
 * Builds an isolated, mathematically balanced 3-month realistic Beirut + International
 * Demonstration Mode dataset. Every account balance reconciles strictly to openingBalanceMinor
 * plus all transaction deltas.
 */
export function buildDemoDataset(referenceDate = new Date()): DatabaseSnapshot {
  const nowIso = referenceDate.toISOString();
  const createdAt = daysAgoIso(referenceDate, 95, 9, 0);
  const categories = buildDefaultCategories(createdAt);

  const lbpToUsd = 1 / DEMO_USD_TO_LBP_RATE;

  const exchangeRates: ExchangeRate[] = [
    {
      id: 'fx_demo_usd_lbp',
      fromCurrency: 'USD',
      toCurrency: 'LBP',
      rate: DEMO_USD_TO_LBP_RATE,
      rateDate: toDateKey(referenceDate),
      source: 'manual',
      updatedAt: nowIso,
    },
  ];

  const baseAccounts: Account[] = [
    {
      id: 'acc_demo_usd_cash',
      name: 'USD Cash Wallet',
      type: 'cash',
      currencyCode: 'USD',
      openingBalanceMinor: 42_000, // $420.00
      currentBalanceMinor: 42_000,
      creditLimitMinor: null,
      icon: 'banknote',
      cardStyle: 'obsidian',
      includeInNetWorth: true,
      isArchived: false,
      sortOrder: 0,
      notes: 'Daily USD cash in wallet',
      createdAt,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    },
    {
      id: 'acc_demo_bank',
      name: 'Bank Checking',
      type: 'bank',
      currencyCode: 'USD',
      openingBalanceMinor: 385_000, // $3,850.00
      currentBalanceMinor: 385_000,
      creditLimitMinor: null,
      icon: 'landmark',
      cardStyle: 'slate',
      includeInNetWorth: true,
      isArchived: false,
      sortOrder: 1,
      notes: 'Primary USD salary & bills account',
      createdAt,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    },
    {
      id: 'acc_demo_lbp_cash',
      name: 'Lebanon LBP Cash',
      type: 'cash',
      currencyCode: 'LBP',
      openingBalanceMinor: 25_000_000, // 25,000,000 LBP
      currentBalanceMinor: 25_000_000,
      creditLimitMinor: null,
      icon: 'wallet',
      cardStyle: 'bronze',
      includeInNetWorth: true,
      isArchived: false,
      sortOrder: 2,
      notes: 'Demo LBP wallet (uses explicit Demo Rate: 89,500 LBP / USD)',
      createdAt,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    },
    {
      id: 'acc_demo_credit',
      name: 'Credit Card',
      type: 'credit_card',
      currencyCode: 'USD',
      openingBalanceMinor: -24_000, // -$240.00 debt
      currentBalanceMinor: -24_000,
      creditLimitMinor: 300_000, // $3,000 limit
      icon: 'credit-card',
      cardStyle: 'graphite',
      includeInNetWorth: true,
      isArchived: false,
      sortOrder: 3,
      notes: 'Travel & online subscriptions card',
      createdAt,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    },
    {
      id: 'acc_demo_savings',
      name: 'Savings Vault',
      type: 'savings',
      currencyCode: 'USD',
      openingBalanceMinor: 720_000, // $7,200.00
      currentBalanceMinor: 720_000,
      creditLimitMinor: null,
      icon: 'piggy-bank',
      cardStyle: 'jade',
      includeInNetWorth: true,
      isArchived: false,
      sortOrder: 4,
      notes: 'Long-term reserve & goals vault',
      createdAt,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    },
  ];

  const vehicles: Vehicle[] = [
    {
      id: 'veh_demo_civic',
      name: '2022 Honda Civic',
      make: 'Honda',
      model: 'Civic',
      year: 2022,
      currentOdometerKm: 42_680,
      purchasePriceMinor: 2_150_000, // $21,500
      currencyCode: 'USD',
      mileageUnit: 'km',
      nextServiceOdometerKm: 45_000,
      nextServiceDate: daysFromNowKey(referenceDate, 42),
      nextInsuranceDate: daysFromNowKey(referenceDate, 88),
      isArchived: false,
      createdAt,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    },
  ];

  const savingsGoals: SavingsGoal[] = [
    {
      id: 'goal_demo_emergency',
      name: 'Emergency Reserve',
      targetAmountMinor: 1_000_000, // $10,000
      currentAmountMinor: 620_000, // $6,200
      currencyCode: 'USD',
      targetDate: daysFromNowKey(referenceDate, 240),
      linkedAccountId: 'acc_demo_savings',
      icon: 'shield-check',
      color: '#1F8A65',
      isCompleted: false,
      isArchived: false,
      createdAt,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    },
    {
      id: 'goal_demo_travel',
      name: 'Mediterranean Trip',
      targetAmountMinor: 350_000, // $3,500
      currentAmountMinor: 145_000, // $1,450
      currencyCode: 'USD',
      targetDate: daysFromNowKey(referenceDate, 160),
      linkedAccountId: 'acc_demo_savings',
      icon: 'plane',
      color: '#4B8EA3',
      isCompleted: false,
      isArchived: false,
      createdAt,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    },
    {
      id: 'goal_demo_workstation',
      name: 'Workstation Upgrade',
      targetAmountMinor: 240_000, // $2,400
      currentAmountMinor: 95_000, // $950
      currencyCode: 'USD',
      targetDate: daysFromNowKey(referenceDate, 110),
      linkedAccountId: null,
      icon: 'laptop',
      color: '#6E74C9',
      isCompleted: false,
      isArchived: false,
      createdAt,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    },
  ];

  const goalContributions: GoalContribution[] = [
    {
      id: 'gc_demo_1',
      goalId: 'goal_demo_emergency',
      amountMinor: 50_000,
      currencyCode: 'USD',
      accountId: 'acc_demo_savings',
      note: 'Monthly reserve allocation',
      occurredAt: daysAgoIso(referenceDate, 34, 10, 0),
      createdAt: daysAgoIso(referenceDate, 34, 10, 0),
      updatedAt: daysAgoIso(referenceDate, 34, 10, 0),
      version: 1,
      deletedAt: null,
    },
    {
      id: 'gc_demo_2',
      goalId: 'goal_demo_emergency',
      amountMinor: 50_000,
      currencyCode: 'USD',
      accountId: 'acc_demo_savings',
      note: 'Monthly reserve allocation',
      occurredAt: daysAgoIso(referenceDate, 4, 10, 0),
      createdAt: daysAgoIso(referenceDate, 4, 10, 0),
      updatedAt: daysAgoIso(referenceDate, 4, 10, 0),
      version: 1,
      deletedAt: null,
    },
    {
      id: 'gc_demo_3',
      goalId: 'goal_demo_travel',
      amountMinor: 25_000,
      currencyCode: 'USD',
      accountId: 'acc_demo_savings',
      note: 'Trip savings deposit',
      occurredAt: daysAgoIso(referenceDate, 12, 11, 0),
      createdAt: daysAgoIso(referenceDate, 12, 11, 0),
      updatedAt: daysAgoIso(referenceDate, 12, 11, 0),
      version: 1,
      deletedAt: null,
    },
  ];

  const budgets: Budget[] = [
    {
      id: 'bud_demo_overall',
      name: 'Monthly Overall',
      categoryId: null,
      amountMinor: 220_000, // $2,200
      currencyCode: 'USD',
      period: 'monthly',
      startDate: null,
      endDate: null,
      rolloverEnabled: false,
      alertThresholdPct: 80,
      isActive: true,
      createdAt,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    },
    {
      id: 'bud_demo_dining',
      name: 'Restaurants & Cafés',
      categoryId: 'cat_restaurants',
      amountMinor: 32_000, // $320
      currencyCode: 'USD',
      period: 'monthly',
      startDate: null,
      endDate: null,
      rolloverEnabled: false,
      alertThresholdPct: 80,
      isActive: true,
      createdAt,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    },
    {
      id: 'bud_demo_groceries',
      name: 'Groceries',
      categoryId: 'cat_groceries',
      amountMinor: 42_000, // $420
      currencyCode: 'USD',
      period: 'monthly',
      startDate: null,
      endDate: null,
      rolloverEnabled: true,
      alertThresholdPct: 80,
      isActive: true,
      createdAt,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    },
    {
      id: 'bud_demo_fuel',
      name: 'Fuel',
      categoryId: 'cat_fuel',
      amountMinor: 16_000, // $160
      currencyCode: 'USD',
      period: 'monthly',
      startDate: null,
      endDate: null,
      rolloverEnabled: false,
      alertThresholdPct: 85,
      isActive: true,
      createdAt,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    },
  ];

  const recurringRules: RecurringRule[] = [
    {
      id: 'rec_demo_rent',
      title: 'Apartment Rent',
      type: 'expense',
      amountMinor: 85_000,
      currencyCode: 'USD',
      categoryId: 'cat_housing',
      accountId: 'acc_demo_bank',
      toAccountId: null,
      frequency: 'monthly',
      customIntervalDays: null,
      startDate: daysFromNowKey(referenceDate, -90),
      endDate: null,
      nextDueDate: daysFromNowKey(referenceDate, 4),
      reminderDaysBefore: 2,
      isPaused: false,
      isSubscription: false,
      notes: 'Monthly lease payment',
      createdAt,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    },
    {
      id: 'rec_demo_gym',
      title: 'Fitness Zone Membership',
      type: 'expense',
      amountMinor: 5_500,
      currencyCode: 'USD',
      categoryId: 'cat_fitness',
      accountId: 'acc_demo_credit',
      toAccountId: null,
      frequency: 'monthly',
      customIntervalDays: null,
      startDate: daysFromNowKey(referenceDate, -90),
      endDate: null,
      nextDueDate: daysFromNowKey(referenceDate, 2),
      reminderDaysBefore: 1,
      isPaused: false,
      isSubscription: true,
      notes: 'Monthly gym subscription',
      createdAt,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    },
    {
      id: 'rec_demo_streaming',
      title: 'Netflix & Spotify',
      type: 'expense',
      amountMinor: 2_698,
      currencyCode: 'USD',
      categoryId: 'cat_subscriptions',
      accountId: 'acc_demo_credit',
      toAccountId: null,
      frequency: 'monthly',
      customIntervalDays: null,
      startDate: daysFromNowKey(referenceDate, -90),
      endDate: null,
      nextDueDate: daysFromNowKey(referenceDate, 7),
      reminderDaysBefore: 1,
      isPaused: false,
      isSubscription: true,
      notes: 'Entertainment subscriptions',
      createdAt,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    },
    {
      id: 'rec_demo_fiber',
      title: 'Home Fiber & Generator',
      type: 'expense',
      amountMinor: 16_500,
      currencyCode: 'USD',
      categoryId: 'cat_utilities',
      accountId: 'acc_demo_bank',
      toAccountId: null,
      frequency: 'monthly',
      customIntervalDays: null,
      startDate: daysFromNowKey(referenceDate, -90),
      endDate: null,
      nextDueDate: daysFromNowKey(referenceDate, 10),
      reminderDaysBefore: 2,
      isPaused: false,
      isSubscription: true,
      notes: 'Ogero fiber + building generator subscription',
      createdAt,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    },
    {
      id: 'rec_demo_salary',
      title: 'Monthly Salary',
      type: 'income',
      amountMinor: 360_000,
      currencyCode: 'USD',
      categoryId: 'cat_salary',
      accountId: 'acc_demo_bank',
      toAccountId: null,
      frequency: 'monthly',
      customIntervalDays: null,
      startDate: daysFromNowKey(referenceDate, -90),
      endDate: null,
      nextDueDate: daysFromNowKey(referenceDate, 14),
      reminderDaysBefore: 0,
      isPaused: false,
      isSubscription: false,
      notes: 'Primary payroll deposit',
      createdAt,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    },
  ];

  // Helper to construct deterministic transactions
  const transactions: Transaction[] = [];
  let seq = 1;

  const pushTx = (opts: {
    type: Transaction['type'];
    amountMinor: number;
    currencyCode?: string;
    accountId: string;
    toAccountId?: string | null;
    toAmountMinor?: number | null;
    toCurrencyCode?: string | null;
    categoryId?: string | null;
    merchant: string;
    notes?: string | null;
    tags?: string[];
    daysAgo: number;
    hour?: number;
    vehicleId?: string | null;
    vehicleExpenseKind?: Transaction['vehicleExpenseKind'];
    fuelLiters?: number | null;
    fuelPricePerLiterMinor?: number | null;
    odometerKm?: number | null;
    isFullTank?: boolean | null;
  }) => {
    const currencyCode = opts.currencyCode ?? 'USD';
    const isLbp = currencyCode === 'LBP';
    const exchangeRate = isLbp ? lbpToUsd : 1;
    const convertedBaseAmountMinor = isLbp
      ? convertMinorAmount(opts.amountMinor, 'LBP', 'USD', lbpToUsd)
      : opts.amountMinor;
    const occurredAt = daysAgoIso(referenceDate, opts.daysAgo, opts.hour ?? 13, (seq * 7) % 55);

    transactions.push({
      id: `tx_demo_${String(seq++).padStart(3, '0')}`,
      type: opts.type,
      amountMinor: opts.amountMinor,
      adjustmentSign: null,
      currencyCode,
      baseCurrencyCode: 'USD',
      exchangeRate,
      convertedBaseAmountMinor,
      accountId: opts.accountId,
      toAccountId: opts.toAccountId ?? null,
      toAmountMinor: opts.toAmountMinor ?? null,
      toCurrencyCode: opts.toCurrencyCode ?? null,
      categoryId: opts.type === 'transfer' ? null : (opts.categoryId ?? null),
      subcategoryId: null,
      merchant: opts.merchant,
      notes: opts.notes ?? null,
      tags: opts.tags ?? [],
      occurredAt,
      recurringId: null,
      recurringOccurrenceDate: null,
      savingsGoalId: null,
      vehicleId: opts.vehicleId ?? null,
      vehicleExpenseKind: opts.vehicleExpenseKind ?? null,
      fuelLiters: opts.fuelLiters ?? null,
      fuelPricePerLiterMinor: opts.fuelPricePerLiterMinor ?? null,
      odometerKm: opts.odometerKm ?? null,
      isFullTank: opts.isFullTank ?? null,
      isExcludedFromReports: false,
      createdAt: occurredAt,
      updatedAt: occurredAt,
      version: 1,
      deletedAt: null,
    });
  };

  // Monthly repeating baseline across 3 months (months offsets: 2 months ago, 1 month ago, current month)
  const monthOffsets = [65, 35, 5];
  monthOffsets.forEach((baseDay, idx) => {
    // Salary
    pushTx({
      type: 'income',
      amountMinor: 360_000,
      accountId: 'acc_demo_bank',
      categoryId: 'cat_salary',
      merchant: 'Monthly Salary',
      notes: 'Payroll direct deposit',
      tags: ['payroll'],
      daysAgo: baseDay + 2,
      hour: 9,
    });

    // Rent
    pushTx({
      type: 'expense',
      amountMinor: 85_000,
      accountId: 'acc_demo_bank',
      categoryId: 'cat_housing',
      merchant: 'Apartment Rent',
      notes: 'Achrafieh lease',
      tags: ['housing', 'fixed'],
      daysAgo: baseDay + 1,
      hour: 10,
    });

    // Utilities & Generator
    pushTx({
      type: 'expense',
      amountMinor: 16_500 + idx * 800,
      accountId: 'acc_demo_bank',
      categoryId: 'cat_utilities',
      merchant: 'Building Generator & Fiber',
      tags: ['utilities'],
      daysAgo: baseDay - 1,
      hour: 11,
    });

    // Subscriptions
    pushTx({
      type: 'expense',
      amountMinor: 1_599,
      accountId: 'acc_demo_credit',
      categoryId: 'cat_subscriptions',
      merchant: 'Netflix',
      tags: ['subscription'],
      daysAgo: baseDay - 2,
      hour: 8,
    });
    pushTx({
      type: 'expense',
      amountMinor: 1_099,
      accountId: 'acc_demo_credit',
      categoryId: 'cat_subscriptions',
      merchant: 'Spotify',
      tags: ['subscription'],
      daysAgo: baseDay - 2,
      hour: 8,
    });
    pushTx({
      type: 'expense',
      amountMinor: 299,
      accountId: 'acc_demo_credit',
      categoryId: 'cat_subscriptions',
      merchant: 'Apple iCloud+',
      tags: ['subscription'],
      daysAgo: baseDay - 3,
      hour: 9,
    });
    pushTx({
      type: 'expense',
      amountMinor: 5_500,
      accountId: 'acc_demo_credit',
      categoryId: 'cat_fitness',
      merchant: 'Fitness Zone',
      tags: ['subscription', 'health'],
      daysAgo: baseDay - 3,
      hour: 18,
    });

    // Savings transfer
    pushTx({
      type: 'transfer',
      amountMinor: 50_000,
      accountId: 'acc_demo_bank',
      toAccountId: 'acc_demo_savings',
      toAmountMinor: 50_000,
      toCurrencyCode: 'USD',
      merchant: 'Monthly Savings Transfer',
      notes: 'Transfer to Savings Vault',
      tags: ['savings'],
      daysAgo: baseDay,
      hour: 12,
    });

    // ATM Cash Withdrawal transfer (keeps USD Cash Wallet realistically funded)
    pushTx({
      type: 'transfer',
      amountMinor: 38_000,
      accountId: 'acc_demo_bank',
      toAccountId: 'acc_demo_usd_cash',
      toAmountMinor: 38_000,
      toCurrencyCode: 'USD',
      merchant: 'ATM Cash Withdrawal',
      notes: 'Monthly USD pocket cash replenishment',
      tags: ['cash', 'atm'],
      daysAgo: baseDay,
      hour: 13,
    });

    // Credit card repayment transfer (NO double-counting as expense!)
    pushTx({
      type: 'transfer',
      amountMinor: 28_000 + idx * 2_000,
      accountId: 'acc_demo_bank',
      toAccountId: 'acc_demo_credit',
      toAmountMinor: 28_000 + idx * 2_000,
      toCurrencyCode: 'USD',
      merchant: 'Credit Card Repayment',
      notes: 'Monthly card statement settlement',
      tags: ['repayment'],
      daysAgo: Math.max(1, baseDay - 4),
      hour: 14,
    });

    // Groceries (mix USD & LBP)
    pushTx({
      type: 'expense',
      amountMinor: 11_450 + idx * 900,
      accountId: 'acc_demo_usd_cash',
      categoryId: 'cat_groceries',
      merchant: 'Spinneys Beirut',
      tags: ['groceries'],
      daysAgo: Math.max(1, baseDay - 1),
      hour: 17,
    });
    pushTx({
      type: 'expense',
      amountMinor: 4_850_000, // ~ $54.19 LBP
      currencyCode: 'LBP',
      accountId: 'acc_demo_lbp_cash',
      categoryId: 'cat_groceries',
      merchant: 'Carrefour City',
      notes: 'Weekly produce & essentials',
      tags: ['groceries', 'lbp'],
      daysAgo: Math.max(2, baseDay - 3),
      hour: 16,
    });
    pushTx({
      type: 'expense',
      amountMinor: 8_900,
      accountId: 'acc_demo_credit',
      categoryId: 'cat_groceries',
      merchant: 'Goodies Market',
      tags: ['groceries'],
      daysAgo: Math.max(1, baseDay - 4),
      hour: 19,
    });
  });

  // Freelance income
  pushTx({
    type: 'income',
    amountMinor: 65_000,
    accountId: 'acc_demo_bank',
    categoryId: 'cat_freelance',
    merchant: 'Product Design Advisory',
    tags: ['freelance'],
    daysAgo: 48,
    hour: 15,
  });
  pushTx({
    type: 'income',
    amountMinor: 48_000,
    accountId: 'acc_demo_bank',
    categoryId: 'cat_freelance',
    merchant: 'Mobile Architecture Audit',
    tags: ['freelance'],
    daysAgo: 18,
    hour: 16,
  });

  // Beirut & international restaurants, cafés, shopping, health
  const lifestyleTxs: {
    daysAgo: number;
    amountMinor: number;
    currencyCode?: string;
    accountId: string;
    categoryId: string;
    merchant: string;
    tags?: string[];
    hour?: number;
  }[] = [
    { daysAgo: 78, amountMinor: 4_800, accountId: 'acc_demo_usd_cash', categoryId: 'cat_restaurants', merchant: 'Em Sherif Café', tags: ['dining'], hour: 20 },
    { daysAgo: 71, amountMinor: 1_250_000, currencyCode: 'LBP', accountId: 'acc_demo_lbp_cash', categoryId: 'cat_restaurants', merchant: 'Kalei Coffee Co.', tags: ['coffee', 'lbp'], hour: 10 },
    { daysAgo: 62, amountMinor: 14_500, accountId: 'acc_demo_credit', categoryId: 'cat_shopping', merchant: 'Zara Beirut Souks', tags: ['shopping'], hour: 17 },
    { daysAgo: 55, amountMinor: 3_600, accountId: 'acc_demo_usd_cash', categoryId: 'cat_restaurants', merchant: 'Roadster Diner', tags: ['dining'], hour: 21 },
    { daysAgo: 49, amountMinor: 2_150_000, currencyCode: 'LBP', accountId: 'acc_demo_lbp_cash', categoryId: 'cat_restaurants', merchant: 'Bartartine', tags: ['breakfast', 'lbp'], hour: 11 },
    { daysAgo: 44, amountMinor: 7_200, accountId: 'acc_demo_credit', categoryId: 'cat_health', merchant: 'Mazen Pharmacy', tags: ['health'], hour: 15 },
    { daysAgo: 38, amountMinor: 5_400, accountId: 'acc_demo_usd_cash', categoryId: 'cat_restaurants', merchant: 'Mayrig', tags: ['dining'], hour: 20 },
    { daysAgo: 29, amountMinor: 1_600_000, currencyCode: 'LBP', accountId: 'acc_demo_lbp_cash', categoryId: 'cat_restaurants', merchant: 'Café Younes', tags: ['coffee', 'lbp'], hour: 9 },
    { daysAgo: 24, amountMinor: 18_900, accountId: 'acc_demo_credit', categoryId: 'cat_shopping', merchant: 'Apple Store Online', tags: ['tech'], hour: 14 },
    { daysAgo: 21, amountMinor: 4_200, accountId: 'acc_demo_usd_cash', categoryId: 'cat_entertainment', merchant: 'VOX Cinemas', tags: ['leisure'], hour: 21 },
    { daysAgo: 16, amountMinor: 6_400, accountId: 'acc_demo_usd_cash', categoryId: 'cat_restaurants', merchant: 'Liza Beirut', tags: ['dining'], hour: 20 },
    { daysAgo: 13, amountMinor: 2_800_000, currencyCode: 'LBP', accountId: 'acc_demo_lbp_cash', categoryId: 'cat_groceries', merchant: 'Spinneys Express', tags: ['groceries', 'lbp'], hour: 18 },
    { daysAgo: 10, amountMinor: 3_400, accountId: 'acc_demo_usd_cash', categoryId: 'cat_personal', merchant: 'Barber & Co.', tags: ['care'], hour: 16 },
    { daysAgo: 8, amountMinor: 5_100, accountId: 'acc_demo_credit', categoryId: 'cat_restaurants', merchant: 'Swiss Butter', tags: ['dining'], hour: 20 },
    { daysAgo: 6, amountMinor: 1_100_000, currencyCode: 'LBP', accountId: 'acc_demo_lbp_cash', categoryId: 'cat_restaurants', merchant: 'Kalei Coffee Co.', tags: ['coffee', 'lbp'], hour: 10 },
    { daysAgo: 3, amountMinor: 9_650, accountId: 'acc_demo_usd_cash', categoryId: 'cat_groceries', merchant: 'Spinneys Beirut', tags: ['groceries'], hour: 17 },
    { daysAgo: 2, amountMinor: 2_900, accountId: 'acc_demo_usd_cash', categoryId: 'cat_restaurants', merchant: 'Barbar Restaurant', tags: ['dining'], hour: 19 },
    { daysAgo: 1, amountMinor: 1_450_000, currencyCode: 'LBP', accountId: 'acc_demo_lbp_cash', categoryId: 'cat_restaurants', merchant: 'Café Younes', tags: ['coffee', 'lbp'], hour: 10 },
    { daysAgo: 0, amountMinor: 4_250, accountId: 'acc_demo_credit', categoryId: 'cat_restaurants', merchant: 'Bartartine Mar Mikhael', tags: ['dining'], hour: 13 },
  ];

  for (const item of lifestyleTxs) {
    pushTx({
      type: 'expense',
      ...item,
    });
  }

  // Cash replenishment transfer (USD Bank -> LBP Cash cross-currency transfer!)
  pushTx({
    type: 'transfer',
    amountMinor: 25_000, // $250
    currencyCode: 'USD',
    accountId: 'acc_demo_bank',
    toAccountId: 'acc_demo_lbp_cash',
    toAmountMinor: 22_375_000, // 250 * 89,500 LBP
    toCurrencyCode: 'LBP',
    merchant: 'USD to LBP Cash Exchange',
    notes: 'Converted $250 at 89,500 LBP/USD demo rate',
    tags: ['fx', 'cash'],
    daysAgo: 26,
    hour: 12,
  });

  // Vehicle fuel & maintenance logs (5 full-tank fill-ups + oil change + parking + wash)
  const fuelLogs = [
    { daysAgo: 74, odometerKm: 40_420, liters: 40.5, amountMinor: 3_645, pricePerLiter: 90, station: 'Medco Fuel' },
    { daysAgo: 56, odometerKm: 40_990, liters: 39.2, amountMinor: 3_528, pricePerLiter: 90, station: 'IPT Station' },
    { daysAgo: 39, odometerKm: 41_540, liters: 38.8, amountMinor: 3_570, pricePerLiter: 92, station: 'TotalEnergies' },
    { daysAgo: 20, odometerKm: 42_110, liters: 40.1, amountMinor: 3_689, pricePerLiter: 92, station: 'Medco Fuel' },
    { daysAgo: 4, odometerKm: 42_680, liters: 39.6, amountMinor: 3_643, pricePerLiter: 92, station: 'IPT Station' },
  ];

  for (const log of fuelLogs) {
    pushTx({
      type: 'expense',
      amountMinor: log.amountMinor,
      accountId: 'acc_demo_usd_cash',
      categoryId: 'cat_fuel',
      merchant: log.station,
      notes: 'Full tank 95 octane',
      tags: ['fuel', 'car'],
      daysAgo: log.daysAgo,
      hour: 17,
      vehicleId: 'veh_demo_civic',
      vehicleExpenseKind: 'fuel',
      fuelLiters: log.liters,
      fuelPricePerLiterMinor: log.pricePerLiter,
      odometerKm: log.odometerKm,
      isFullTank: true,
    });
  }

  pushTx({
    type: 'expense',
    amountMinor: 11_500, // $115
    accountId: 'acc_demo_credit',
    categoryId: 'cat_car_maint',
    merchant: 'Honda Authorized Service',
    notes: 'Synthetic oil change & filter at 41,500 km',
    tags: ['car', 'maintenance'],
    daysAgo: 41,
    hour: 11,
    vehicleId: 'veh_demo_civic',
    vehicleExpenseKind: 'oil_change',
    odometerKm: 41_500,
  });

  pushTx({
    type: 'expense',
    amountMinor: 4_500,
    accountId: 'acc_demo_usd_cash',
    categoryId: 'cat_car_maint',
    merchant: 'Tire Balance & Alignment',
    tags: ['car', 'maintenance'],
    daysAgo: 15,
    hour: 14,
    vehicleId: 'veh_demo_civic',
    vehicleExpenseKind: 'maintenance',
    odometerKm: 42_250,
  });

  pushTx({
    type: 'expense',
    amountMinor: 1_200,
    accountId: 'acc_demo_usd_cash',
    categoryId: 'cat_parking',
    merchant: 'Downtown Beirut Parking',
    tags: ['car', 'parking'],
    daysAgo: 7,
    hour: 19,
    vehicleId: 'veh_demo_civic',
    vehicleExpenseKind: 'parking',
  });

  // Reconcile every demo account balance strictly from openingBalanceMinor + transactions
  const accounts = recalculateAllAccountBalances(baseAccounts, transactions);

  const settings = buildDefaultSettings({
    hasCompletedOnboarding: true,
    isDemoMode: true,
    baseCurrency: 'USD',
    lastUsedAccountId: 'acc_demo_usd_cash',
    lastUsedCurrency: 'USD',
    recentCategoryIds: ['cat_restaurants', 'cat_groceries', 'cat_fuel', 'cat_shopping', 'cat_subscriptions'],
  });

  const monthlyReports = computeSyncedMonthlyReports({
    transactions,
    accounts,
    categories,
    budgets,
    existingReports: [],
    baseCurrency: settings.baseCurrency,
    now: referenceDate,
  });

  // Mark the most recent non-empty report as unseen in Demo Mode so the user sees the "New" badge
  const latestNonEmpty = monthlyReports.find((r) => !r.isEmpty);
  if (latestNonEmpty) {
    latestNonEmpty.isSeen = false;
  }

  return {
    settings,
    accounts,
    categories,
    transactions,
    budgets,
    savingsGoals,
    goalContributions,
    vehicles,
    recurringRules,
    recurringOccurrences: [],
    exchangeRates,
    syncOutbox: [],
    monthlyReports,
  };
}
