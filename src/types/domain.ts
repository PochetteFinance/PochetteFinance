export type CurrencyCode =
  | 'USD'
  | 'LBP'
  | 'EUR'
  | 'GBP'
  | 'AED'
  | 'SAR'
  | 'CAD'
  | 'CHF'
  | 'AUD'
  | 'JPY'
  | 'TRY'
  | 'EGP'
  | 'JOD'
  | 'KWD'
  | (string & {});

export interface CurrencyInfo {
  code: string;
  name: string;
  symbol: string;
  minorUnitDigits: 0 | 2 | 3;
  symbolPosition: 'prefix' | 'suffix';
}

export interface ExchangeRate {
  id: string;
  fromCurrency: string;
  toCurrency: string;
  rate: number;
  rateDate: string; // YYYY-MM-DD
  source: 'manual' | 'online';
  updatedAt: string;
  deletedAt?: string | null;
}

export type AccountType =
  | 'cash'
  | 'bank'
  | 'debit'
  | 'credit_card'
  | 'savings'
  | 'investment'
  | 'asset'
  | 'loan'
  | 'other';

export type AccountCardColor =
  | 'obsidian'
  | 'graphite'
  | 'titanium'
  | 'porcelain'
  | 'silver'
  | 'champagne'
  | 'rosegold'
  | 'bronze'
  | 'navy'
  | 'slate'
  | 'royal'
  | 'sapphire'
  | 'ocean'
  | 'jade'
  | 'forest'
  | 'sage'
  | 'crimson'
  | 'cerise'
  | 'rose'
  | 'plum'
  | 'amethyst'
  | 'indigo'
  | 'sunset'
  | 'amber';

export type AccountCardPattern =
  | 'guilloche'
  | 'contour'
  | 'geometric'
  | 'mesh'
  | 'monolith'
  | 'grid'
  | 'ribbon'
  | 'emblem'
  | 'circuit'
  | 'orbit'
  | 'strata'
  | 'vertex'
  | 'carbon'
  | 'ripple'
  | 'chevron'
  | 'nebula'
  | 'lattice'
  | 'origami'
  | 'meridian'
  | 'helix';

export type AccountCardIssuer = 'whish' | 'omt' | 'bank-audi' | 'blom' | 'byblos';

export type AccountCardStyle =
  | AccountCardColor
  | `${AccountCardColor}:${AccountCardPattern}`
  | `${AccountCardColor}:${AccountCardPattern}:${AccountCardIssuer}`;

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  currencyCode: string;
  openingBalanceMinor: number;
  currentBalanceMinor: number;
  creditLimitMinor: number | null;
  icon: string;
  cardStyle: AccountCardStyle;
  includeInNetWorth: boolean;
  isArchived: boolean;
  sortOrder: number;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
  deletedAt: string | null;
}

export type CategoryKind = 'expense' | 'income';

export interface Category {
  id: string;
  name: string;
  kind: CategoryKind;
  icon: string;
  color: string;
  parentId: string | null;
  sortOrder: number;
  isSystem: boolean;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
  version: number;
  deletedAt: string | null;
}

export type TransactionType = 'expense' | 'income' | 'transfer' | 'adjustment';

export type VehicleExpenseKind =
  | 'fuel'
  | 'maintenance'
  | 'repair'
  | 'oil_change'
  | 'tires'
  | 'insurance'
  | 'registration'
  | 'parking'
  | 'wash'
  | 'other';

export interface Transaction {
  id: string;
  type: TransactionType;
  /** Always a non-negative integer in minor units of currencyCode */
  amountMinor: number;
  /** Used only when type === 'adjustment' (+1 increases account balance, -1 decreases it) */
  adjustmentSign: 1 | -1 | null;
  currencyCode: string;
  baseCurrencyCode: string;
  /** Exchange rate multiplying 1 unit of currencyCode -> baseCurrencyCode at transaction time. Null when unavailable. */
  exchangeRate: number | null;
  /** Converted integer minor units in baseCurrencyCode at historical rate. Null when exchangeRate is null. */
  convertedBaseAmountMinor: number | null;
  accountId: string;
  toAccountId: string | null;
  /** Destination amount in minor units of toCurrencyCode (for cross-currency transfers) */
  toAmountMinor: number | null;
  toCurrencyCode: string | null;
  categoryId: string | null;
  subcategoryId: string | null;
  merchant: string;
  notes: string | null;
  tags: string[];
  occurredAt: string; // ISO-8601 timestamp
  recurringId: string | null;
  recurringOccurrenceDate: string | null; // YYYY-MM-DD
  savingsGoalId: string | null;
  vehicleId: string | null;
  vehicleExpenseKind: VehicleExpenseKind | null;
  fuelLiters: number | null;
  fuelPricePerLiterMinor: number | null;
  odometerKm: number | null;
  isFullTank: boolean | null;
  isExcludedFromReports: boolean;
  createdAt: string;
  updatedAt: string;
  version: number;
  deletedAt: string | null;
}

export type BudgetPeriod = 'weekly' | 'monthly' | 'custom';

export interface Budget {
  id: string;
  name: string;
  categoryIds: string[]; // empty => overall budget
  amountMinor: number;
  currencyCode: string;
  period: BudgetPeriod;
  startDate: string | null; // YYYY-MM-DD for custom
  endDate: string | null; // YYYY-MM-DD for custom
  rolloverEnabled: boolean;
  alertThresholdPct: number; // e.g. 80
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  version: number;
  deletedAt: string | null;
}

export interface SavingsGoal {
  id: string;
  name: string;
  targetAmountMinor: number;
  currentAmountMinor: number;
  currencyCode: string;
  targetDate: string | null; // YYYY-MM-DD
  linkedAccountId: string | null;
  icon: string;
  color: string;
  isCompleted: boolean;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
  version: number;
  deletedAt: string | null;
}

export interface GoalContribution {
  id: string;
  goalId: string;
  /** Positive for contribution, negative for withdrawal */
  amountMinor: number;
  currencyCode: string;
  accountId: string | null;
  note: string | null;
  occurredAt: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  deletedAt: string | null;
}

export interface Vehicle {
  id: string;
  name: string;
  make: string;
  model: string;
  year: number | null;
  currentOdometerKm: number;
  purchasePriceMinor: number | null;
  currencyCode: string;
  mileageUnit: 'km' | 'mi';
  nextServiceOdometerKm: number | null;
  nextServiceDate: string | null;
  nextInsuranceDate: string | null;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
  version: number;
  deletedAt: string | null;
}

export type RecurrenceFrequency =
  | 'weekly'
  | 'biweekly'
  | 'monthly'
  | 'quarterly'
  | 'yearly'
  | 'custom_days';

export interface RecurringRule {
  id: string;
  title: string;
  type: 'expense' | 'income' | 'transfer';
  amountMinor: number;
  currencyCode: string;
  categoryId: string | null;
  accountId: string;
  toAccountId: string | null;
  frequency: RecurrenceFrequency;
  customIntervalDays: number | null;
  startDate: string; // YYYY-MM-DD
  endDate: string | null; // YYYY-MM-DD
  nextDueDate: string; // YYYY-MM-DD
  reminderDaysBefore: number;
  isPaused: boolean;
  isSubscription: boolean;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
  deletedAt: string | null;
}

export interface RecurringOccurrence {
  id: string;
  recurringId: string;
  dueDate: string; // YYYY-MM-DD
  status: 'confirmed' | 'skipped' | 'rescheduled';
  rescheduledTo: string | null;
  transactionId: string | null;
  createdAt: string;
}

export type AppearanceMode = 'system' | 'light' | 'dark';
export type AccentPreset = 'jade' | 'slate' | 'bronze' | 'graphite';
export type HeroCardStyle =
  | 'carbon_classic'
  | 'carbon_twill'
  | 'blank'
  | 'leather_black'
  | 'leather_espresso'
  | 'brushed_steel'
  | 'rose_gold'
  | 'obsidian_gold'
  | 'emerald_marble'
  | 'midnight_guilloche'
  | 'aurora_glass'
  | 'damascus_steel';

export interface NotificationSettings {
  bills: boolean;
  recurring: boolean;
  budgetThresholds: boolean;
  budgetOverruns: boolean;
  dailyReminder: boolean;
  dailyReminderHour: number; // 0-23
  goalMilestones: boolean;
  vehicleMaintenance: boolean;
}

export interface AppSettings {
  systemAssistantEnabled?: boolean;
  hasCompletedOnboarding: boolean;
  acceptedTermsVersion?: string | null;
  acceptedTermsAt?: string | null;
  baseCurrency: string;
  appearanceMode: AppearanceMode;
  accentPreset: AccentPreset;
  heroCardStyle?: HeroCardStyle;
  hideBalances: boolean;
  appLockEnabled: boolean;
  biometricsEnabled: boolean;
  /** 0 = immediate, 30, 60, 300, -1 = never */
  autoLockTimeoutSec: number;
  hideNotificationAmounts: boolean;
  /** Automatically fetch online FX rates for foreign currencies (never overwrites manual overrides). Default: true */
  autoSyncExchangeRates?: boolean;
  notifications: NotificationSettings;
  aiConsentGranted: boolean;
  aiLedgerConsentGranted?: boolean;
  aiProviderEndpoint: string | null;
  cloudSyncEnabled: boolean;
  syncOwnerId?: string;
  syncEpoch?: number;
  lastSyncedAt: string | null;
  lastUsedAccountId: string | null;
  lastUsedCurrency: string | null;
  recentCategoryIds: string[];
  includeIousInNetWorth?: boolean;
}

export type IouDirection = 'owed_to_me' | 'i_owe';
export type IouStatus = 'open' | 'partial' | 'settled' | 'written_off';
export type IouSettlementKind = 'payment' | 'offset' | 'write_off';

export interface IouPerson {
  id: string;
  name: string;
  avatarColor: string;
  notes: string | null;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
  version: number;
  deletedAt: string | null;
}

export interface IouItem {
  id: string;
  personId: string;
  direction: IouDirection;
  /** Parent expense transaction when created from a bill split; null for standalone IOUs */
  sourceTransactionId: string | null;
  /** Original IOU amount in integer minor units of currencyCode */
  originalAmountMinor: number;
  /** Remaining unsettled amount in integer minor units of currencyCode */
  remainingAmountMinor: number;
  currencyCode: string;
  status: IouStatus;
  occurredAt: string; // ISO-8601
  note: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
  deletedAt: string | null;
}

export interface IouSettlement {
  id: string;
  iouItemId: string;
  /** Linked adjustment transaction when real cash/wallet moved; null for offset/write_off */
  settlementTransactionId: string | null;
  /** Actual payment amount in integer minor units of currencyCode */
  amountMinor: number;
  currencyCode: string;
  /** Equivalent amount deducted from iouItem.remainingAmountMinor (in the IOU's currency) */
  appliedToIouMinor: number;
  /** Exchange rate used when currencyCode !== iouItem.currencyCode */
  exchangeRate: number | null;
  kind: IouSettlementKind;
  occurredAt: string; // ISO-8601
  note: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
  deletedAt: string | null;
}

export type SyncEntityType =
  | 'accounts'
  | 'categories'
  | 'transactions'
  | 'budgets'
  | 'savings_goals'
  | 'goal_contributions'
  | 'vehicles'
  | 'recurring_rules'
  | 'recurring_occurrences'
  | 'exchange_rates'
  | 'iou_people'
  | 'iou_items'
  | 'iou_settlements';

export interface SyncOutboxItem {
  id: string;
  entityType: SyncEntityType;
  entityId: string;
  operation: 'upsert' | 'delete';
  payloadJson: string;
  createdAt: string;
  retryCount: number;
  lastError: string | null;
}

export type DatePeriodPreset = 'week' | 'month' | 'quarter' | 'year' | 'custom';

export interface DateRange {
  startIso: string;
  endIso: string;
  label: string;
  preset: DatePeriodPreset;
}

export interface TransactionFilter {
  search?: string;
  types?: TransactionType[];
  categoryIds?: string[];
  accountIds?: string[];
  currencies?: string[];
  tags?: string[];
  minAmountMinor?: number | null;
  maxAmountMinor?: number | null;
  startIso?: string | null;
  endIso?: string | null;
  vehicleId?: string | null;
  sortBy?: 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc';
}

export const LIABILITY_ACCOUNT_TYPES: ReadonlySet<AccountType> = new Set([
  'credit_card',
  'loan',
]);

export function isLiabilityAccount(type: AccountType): boolean {
  return LIABILITY_ACCOUNT_TYPES.has(type);
}

// ============================================================================
// Monthly Reports (End-of-Month Financial Archive)
// ============================================================================

export interface MonthlyReportCategoryItem {
  categoryId: string;
  categoryName: string;
  kind: CategoryKind;
  icon: string;
  color: string;
  amountMinor: number;
  sharePct: number;
  transactionCount: number;
  budgetLimitMinor: number | null;
  budgetUtilizationPct: number | null;
  previousAmountMinor: number;
  deltaPct: number | null;
}

export interface MonthlyReportDailyPoint {
  dateKey: string; // YYYY-MM-DD
  dayOfMonth: number;
  expenseMinor: number;
  incomeMinor: number;
  transferMinor: number;
  transactionCount: number;
}

export interface MonthlyReportFixedDiscretionary {
  fixedMinor: number;
  discretionaryMinor: number;
  fixedPct: number;
  discretionaryPct: number;
}

export interface MonthlyReportOverAverageAlert {
  categoryId: string;
  categoryName: string;
  currentMinor: number;
  threeMonthAvgMinor: number;
  exceedPct: number;
}

export interface MonthlyReportHighlights {
  highestSingleExpense: {
    transactionId: string;
    merchant: string;
    amountMinor: number;
    categoryName: string;
    occurredAt: string;
  } | null;
  mostFrequentCategory: {
    categoryId: string;
    categoryName: string;
    count: number;
    amountMinor: number;
  } | null;
  topMerchant: {
    merchant: string;
    amountMinor: number;
    transactionCount: number;
  } | null;
  overAverageCategories: MonthlyReportOverAverageAlert[];
}

export interface MonthlyReportTransactionSnapshot {
  id: string;
  type: TransactionType;
  amountMinor: number;
  adjustmentSign: 1 | -1 | null;
  currencyCode: string;
  convertedBaseAmountMinor: number | null;
  accountId: string;
  accountName: string;
  toAccountId: string | null;
  toAccountName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  categoryIcon: string | null;
  categoryColor: string | null;
  merchant: string;
  notes: string | null;
  occurredAt: string;
  recurringId: string | null;
}

export interface MonthlyReport {
  id: string;
  /** Unique YYYY-MM key (e.g. "2026-11") */
  monthYear: string;
  generatedAt: string; // ISO-8601
  isSeen: boolean;
  isEmpty: boolean;
  baseCurrency: string;
  totalIncomeMinor: number;
  totalExpensesMinor: number;
  netSavingsMinor: number;
  savingsRatePct: number | null;
  dailyBurnRateMinor: number;
  totalTransfersMinor: number;
  transferCount: number;
  transactionCount: number;
  categoryBreakdown: MonthlyReportCategoryItem[];
  incomeCategoryBreakdown: MonthlyReportCategoryItem[];
  dailyTrend: MonthlyReportDailyPoint[];
  fixedVsDiscretionary: MonthlyReportFixedDiscretionary;
  highlights: MonthlyReportHighlights;
  transactionsSnapshot: MonthlyReportTransactionSnapshot[];
}
