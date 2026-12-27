import type { DateRange, Transaction } from './domain';

export interface PeriodSummary {
  range: DateRange;
  baseCurrency: string;
  availableBalanceMinor: number;
  totalAssetsMinor: number;
  totalLiabilitiesMinor: number;
  netWorthMinor: number;
  incomeMinor: number;
  expenseMinor: number;
  netSavingsMinor: number;
  /** Percentage 0..100 (or negative if overspent); null if income === 0 */
  savingsRatePct: number | null;
  averageDailyExpenseMinor: number;
  /** Month-over-month or period-over-period % delta for expenses; null if prior === 0 */
  expenseDeltaPct: number | null;
  /** Period-over-period % delta for income; null if prior === 0 */
  incomeDeltaPct: number | null;
  /** Number of transactions in period missing an exchange rate conversion */
  unconvertedTransactionCount: number;
  /** Accounts missing a live exchange rate for current valuation */
  unconvertedAccountIds: string[];
}

export interface CategoryBreakdownItem {
  categoryId: string;
  categoryName: string;
  icon: string;
  color: string;
  amountMinor: number;
  sharePct: number;
  transactionCount: number;
  previousAmountMinor: number;
  deltaPct: number | null;
  transactionIds: string[];
}

export interface TimeSeriesPoint {
  key: string;
  label: string;
  valueMinor: number;
  secondaryMinor?: number;
  dateIso: string;
}

export interface IncomeExpenseBarPoint {
  key: string;
  label: string;
  incomeMinor: number;
  expenseMinor: number;
  netMinor: number;
}

export type MonthlyComparisonMetric = 'expense' | 'savings' | 'income';

export interface MonthlyComparisonPoint {
  /** YYYY-MM */
  key: string;
  /** 0..11 */
  monthIndex: number;
  /** Short month label e.g. 'Jan' */
  shortLabel: string;
  /** Full month label e.g. 'January' */
  fullLabel: string;
  incomeMinor: number;
  expenseMinor: number;
  savingsMinor: number;
  /** Month-over-month signed change in minor units vs previous month */
  expenseDeltaMinor: number | null;
  expenseDeltaPct: number | null;
  incomeDeltaMinor: number | null;
  incomeDeltaPct: number | null;
  savingsDeltaMinor: number | null;
  savingsDeltaPct: number | null;
  /** Comparison month label e.g. 'Dec 2025' or 'May' */
  previousMonthLabel: string;
  /** True when the month is strictly after `now`'s month */
  isFuture: boolean;
}

export interface YearlyMonthlyComparison {
  year: number;
  months: MonthlyComparisonPoint[];
  hasAnyData: boolean;
}

export interface BudgetStatus {
  budgetId: string;
  name: string;
  categoryIds: string[];
  currencyCode: string;
  limitMinor: number;
  rolloverMinor: number;
  effectiveLimitMinor: number;
  spentMinor: number;
  remainingMinor: number;
  utilizationPct: number;
  dailyAllowanceMinor: number;
  daysRemaining: number;
  health: 'healthy' | 'approaching' | 'exceeded';
}

export interface HeatmapDay {
  dateKey: string;
  dayOfMonth: number;
  weekday: number; // 0=Mon..6=Sun
  expenseMinor: number;
  transactionCount: number;
  intensity: 0 | 1 | 2 | 3 | 4;
}

export interface MerchantBreakdownItem {
  merchant: string;
  amountMinor: number;
  transactionCount: number;
  sharePct: number;
  lastOccurredAt: string;
  transactionIds: string[];
}

export interface VehicleAnalyticsSummary {
  vehicleId: string;
  currencyCode: string;
  totalSpentMinor: number;
  monthlyAverageMinor: number;
  yearlyTotalMinor: number;
  fuelSpentMinor: number;
  maintenanceSpentMinor: number;
  insuranceSpentMinor: number;
  otherSpentMinor: number;
  totalLiters: number;
  averageFuelPricePerLiterMinor: number | null;
  /** Cost per km in base currency minor units; null if insufficient odometer range */
  costPerKmMinor: number | null;
  /** Liters per 100 km calculated strictly from consecutive full-tank entries; null if <2 reliable full-tank logs */
  litersPer100Km: number | null;
  fuelTrend: TimeSeriesPoint[];
  weeklyFuelTrend: TimeSeriesPoint[];
  transactionCount: number;
}

export type InsightKind = 'fact' | 'projection' | 'suggestion';
export type InsightSeverity = 'positive' | 'neutral' | 'warning';

export interface FinancialInsight {
  id: string;
  kind: InsightKind;
  severity: InsightSeverity;
  priority: number; // higher = more important
  title: string;
  body: string;
  metricLabel?: string;
  categoryId?: string;
  relatedTransactionIds?: string[];
}

export type AdvisorVerdict = 'safe' | 'caution' | 'high_risk';
export type AdvisorPillarStatus = 'good' | 'warning' | 'danger' | 'neutral';

export interface AdvisorPillar {
  id: 'runway' | 'budget' | 'savings' | 'forecast';
  label: string;
  status: AdvisorPillarStatus;
  headline: string;
  detail: string;
  beforeValue?: string;
  afterValue?: string;
  /** Optional 0..150 percentage for rendering a sleek utilization bar */
  progressPct?: number;
}

export interface AdvisorHorizonPoint {
  monthLabel: string;
  projectedEndBalanceMinor: number;
  projectedNetSavingsMinor: number;
  shortfall: boolean;
}

export interface AdvisorFollowUpChip {
  label: string;
  prompt: string;
}

export interface AdvisorScenarioSnapshot {
  kind:
    | 'purchase'
    | 'recurring'
    | 'safe_to_spend'
    | 'forecast'
    | 'savings_what_if'
    | 'income_what_if'
    | 'diagnostic'
    | 'goal_plan'
    | 'debt_payoff'
    | 'vehicle_costs'
    | 'financial_health';
  amountMinor: number;
  currencyCode: string;
  itemLabel?: string;
  categoryId?: string | null;
  categoryName?: string | null;
  frequency?: 'once' | 'weekly' | 'biweekly' | 'monthly' | 'yearly';
  installments?: number;
  delayMonths?: number;
  includeSavingsAccounts?: boolean;
}

export interface AdvisorReport {
  verdict: AdvisorVerdict;
  verdictTitle: string;
  verdictSubtitle: string;
  currencyCode: string;
  metrics: {
    label: string;
    value: string;
    tone: AdvisorPillarStatus;
  }[];
  pillars: AdvisorPillar[];
  horizon?: AdvisorHorizonPoint[];
  recommendations: string[];
  followUps: AdvisorFollowUpChip[];
  /** Optional subtle transparency note when data is sparse or assumed */
  assumptionNote?: string;
  scenario?: AdvisorScenarioSnapshot;
}

export type AdvisorActionPrompt = 'sign_in' | 'enable_cloud_ai';

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  source: 'offline_engine' | 'cloud_ai' | 'offline_advisor' | 'cloud_advisor';
  createdAt: string;
  supportingTransactionIds?: string[];
  disclaimer?: string;
  advisorReport?: AdvisorReport;
  followUps?: AdvisorFollowUpChip[];
  actionPrompt?: AdvisorActionPrompt;
}

export interface FinanceAnalyticsBundle {
  summary: PeriodSummary;
  categoryBreakdown: CategoryBreakdownItem[];
  dailySpending: TimeSeriesPoint[];
  cumulativeSpending: TimeSeriesPoint[];
  incomeVsExpense: IncomeExpenseBarPoint[];
  netWorthHistory: TimeSeriesPoint[];
  savingsGrowth: TimeSeriesPoint[];
  budgetStatuses: BudgetStatus[];
  recurringVsOneTime: {
    recurringMinor: number;
    oneTimeMinor: number;
    recurringPct: number;
  };
  heatmap: HeatmapDay[];
  merchants: MerchantBreakdownItem[];
  insights: FinancialInsight[];
}

export interface SupportingTransactionsQuery {
  ids: string[];
  transactions: Transaction[];
}

export type PeriodComparisonMetric = 'cash_flow' | 'expenses' | 'income';

export interface PeriodComparisonPoint {
  index: number;
  label: string;
  fullLabel: string;
  /** Cumulative value for the current period (null for future days not yet reached) */
  currentCashFlowMinor: number | null;
  currentExpensesMinor: number | null;
  currentIncomeMinor: number | null;
  /** Cumulative value for the immediately previous period */
  previousCashFlowMinor: number;
  previousExpensesMinor: number;
  previousIncomeMinor: number;
  /** Cumulative value for the same period one year earlier */
  lastYearCashFlowMinor: number;
  lastYearExpensesMinor: number;
  lastYearIncomeMinor: number;
}

export interface PeriodComparisonData {
  periodBannerLabel: string;
  currentLabel: string;
  previousLabel: string;
  lastYearLabel: string;
  points: PeriodComparisonPoint[];
  /** Last index (inclusive) with current-period data (stops at today for an in-progress period) */
  currentCutoffIndex: number;
  hasAnyData: boolean;
}
