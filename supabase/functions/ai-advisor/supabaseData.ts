// Read-only Supabase PostgREST queries and deterministic financial calculations
// for the online AI Advisor. Uses ONLY the caller's Bearer JWT + anon key (RLS enforced).
// Never selects private notes, credentials, or raw device/user IDs for LLM prompts.

export type FetchLike = typeof fetch;

export interface SupabaseAuthContext {
  supabaseUrl: string;
  anonKey: string;
  authorization: string;
  signal: AbortSignal;
  send: FetchLike;
}

interface AccountRow {
  id: string;
  name: string;
  type: string;
  currency_code: string;
  current_balance_minor: number;
  credit_limit_minor: number | null;
  include_in_net_worth: boolean;
}

interface CategoryRow {
  id: string;
  name: string;
  kind: string;
  parent_id: string | null;
}

interface BudgetRow {
  id: string;
  name: string;
  category_id: string | null;
  amount_minor: number;
  currency_code: string;
  period: string;
  start_date?: string | null;
  end_date?: string | null;
  alert_threshold_pct?: number | null;
  rollover_enabled: boolean;
  is_active: boolean;
}

interface RecurringRuleRow {
  id: string;
  title: string;
  type: 'expense' | 'income' | 'transfer';
  amount_minor: number;
  currency_code: string;
  category_id: string | null;
  frequency: string;
  custom_interval_days: number | null;
  next_due_date: string;
  end_date: string | null;
  is_paused: boolean;
  is_subscription: boolean;
}

interface SavingsGoalRow {
  id: string;
  name: string;
  target_amount_minor: number;
  current_amount_minor: number;
  currency_code: string;
  target_date: string | null;
  is_completed: boolean;
}

interface ExchangeRateRow {
  from_currency: string;
  to_currency: string;
  rate: number;
  rate_date: string;
}

interface TransactionRow {
  type: string;
  amount_minor: number;
  currency_code: string;
  base_currency_code: string;
  exchange_rate: number | null;
  converted_base_amount_minor: number | null;
  category_id: string | null;
  subcategory_id: string | null;
  merchant: string;
  occurred_at: string;
  is_excluded_from_reports: boolean;
  recurring_id?: string | null;
  vehicle_id?: string | null;
  vehicle_expense_kind?: string | null;
  fuel_liters?: number | null;
  odometer_km?: number | null;
  tags_json?: string | null;
}

interface RecurringOccurrenceRow {
  recurring_id: string;
  due_date: string;
  status: string;
  rescheduled_to?: string | null;
}

export interface ScheduledCashflowEvent {
  ruleId: string;
  title: string;
  type: 'expense' | 'income';
  amountMinor: number;
  dateKey: string;
}

export interface LumpyFutureEvent {
  ruleId: string;
  title: string;
  dateKey: string;
  monthOffset: number;
  amountMinor: number;
  smoothedMonthlyMinor: number;
}

interface VehicleRow {
  id: string;
  name: string;
  make: string;
  model: string;
  year: number | null;
  current_odometer_km: number;
  mileage_unit?: string | null;
  next_service_odometer_km?: number | null;
  currency_code: string;
  next_service_date: string | null;
  next_insurance_date: string | null;
}

interface GoalContributionRow {
  goal_id: string;
  amount_minor: number;
  currency_code?: string | null;
  occurred_at: string;
}

export interface AdvisorFinancialBaseline {
  asOfDate: string;
  baseCurrency: string;
  monthLabel: string;
  daysLeftInMonth: number;
  isEmptyLedger: boolean;
  balances: {
    spendableCashMinor: number;
    formattedSpendableCash: string;
    protectedSavingsMinor: number;
    formattedProtectedSavings: string;
    otherAssetsMinor: number;
    liabilitiesMinor: number;
    netWorthMinor: number;
    formattedNetWorth: string;
    accounts: {
      name: string;
      type: string;
      currency: string;
      balanceMinor: number;
      formattedBalance: string;
      baseBalanceMinor: number | null;
      formattedBaseBalance: string | null;
      includeInNetWorth?: boolean;
      creditLimitMinor?: number | null;
      formattedCreditLimit?: string | null;
      creditUtilizationPct?: number | null;
      missingExchangeRate?: boolean;
    }[];
  };
  thisMonth: {
    incomeMinor: number;
    formattedIncome: string;
    expenseMinor: number;
    formattedExpense: string;
    variableExpenseMinor: number;
    formattedVariableExpense: string;
    netSavingsMinor: number;
    formattedNetSavings: string;
    savingsRatePct: number | null;
    averageDailyExpenseMinor: number;
    formattedAvgDailyExpense: string;
    currentDailyVariableMinor: number;
    formattedCurrentDailyVariable: string;
    projectedDailyVariableMinor: number;
    formattedProjectedDailyVariable: string;
    topCategories: {
      category: string;
      amountMinor: number;
      formattedAmount: string;
      sharePct: number;
      previousMonthMinor?: number;
      deltaPct?: number | null;
    }[];
    topMerchants: {
      merchant: string;
      amountMinor: number;
      formattedAmount: string;
      transactionCount: number;
      sharePct: number;
    }[];
  };
  lastMonth: {
    monthLabel: string;
    incomeMinor: number;
    expenseMinor: number;
    formattedExpense: string;
    netSavingsMinor: number;
  } | null;
  monthlyAverages: {
    monthsSampled: number;
    completedMonthsOnly: boolean;
    avgIncomeMinor: number;
    avgExpenseMinor: number;
    avgNetSavingsMinor: number;
  };
  signals: {
    monthElapsedPct: number;
    historicalDailyVariableMinor: number;
    formattedHistoricalDailyVariable: string;
    velocityDeltaPct: number | null;
    projectedMonthIncomeMinor: number;
    formattedProjectedMonthIncome: string;
    projectedMonthExpenseMinor: number;
    formattedProjectedMonthExpense: string;
    projectedMonthNetMinor: number;
    formattedProjectedMonthNet: string;
    projectedVsLastMonthPct: number | null;
    totalRequiredGoalMonthlyMinor: number;
    formattedTotalRequiredGoalMonthly: string;
    emergencyFundMonths: number | null;
    missingFxCurrencies: string[];
    creditAlerts: {
      accountName: string;
      currency: string;
      balanceMinor: number;
      formattedBalance: string;
      creditLimitMinor: number;
      formattedCreditLimit: string;
      utilizationPct: number;
    }[];
    upcomingRenewals: {
      kind: 'lumpy_bill' | 'vehicle_service' | 'vehicle_insurance';
      title: string;
      date: string;
      daysUntil: number;
      amountMinor: number | null;
      formattedAmount: string | null;
    }[];
    anomalies: {
      merchant: string;
      category: string;
      amountMinor: number;
      formattedAmount: string;
      date: string;
      shareOfVariablePct: number;
      ratioToMedian: number;
    }[];
    dataTruncated: boolean;
  };
  runway: {
    endingCashMinor: number;
    formattedEndingCash: string;
    lowestBalanceMinor: number;
    formattedLowestBalance: string;
    lowestBalanceDate: string;
    firstNegativeDate: string | null;
    triggerBill: { title: string; amountMinor: number; formattedAmount: string; dueDate: string } | null;
    projectedVariableRemainingMinor: number;
    formattedProjectedVariableRemaining: string;
    safetyBufferMinor: number;
    safeToSpendMinor: number;
    formattedSafeToSpend: string;
  };
  recurring: {
    monthlyExpenseMinor: number;
    monthlyIncomeMinor: number;
    upcomingBillsThisMonthMinor: number;
    upcomingIncomeThisMonthMinor: number;
    upcomingBills: { title: string; amountMinor: number; formattedAmount: string; dueDate: string }[];
    topSubscriptions: { title: string; monthlyMinor: number; formattedMonthly: string; frequency: string }[];
  };
  budgets: {
    name: string;
    category: string | null;
    currency: string;
    spentMinor: number | null;
    formattedSpent: string | null;
    limitMinor: number;
    formattedLimit: string;
    remainingMinor: number | null;
    utilizationPct: number | null;
    projectedUtilizationPct: number | null;
    health: 'healthy' | 'approaching' | 'exceeded' | 'missing_rate';
  }[];
  savingsGoals: {
    name: string;
    currency: string;
    currentMinor: number;
    formattedCurrent: string;
    targetMinor: number;
    formattedTarget: string;
    remainingMinor: number;
    formattedRemaining: string;
    progressPct: number;
    targetDate: string | null;
    monthsUntilTarget: number | null;
    requiredMonthlyMinor: number | null;
    formattedRequiredMonthly: string | null;
  }[];
  exchangeRates: Record<string, number>;
}

const ZERO_DECIMAL = new Set(['LBP', 'JPY', 'KRW', 'VND']);
const THREE_DECIMAL = new Set(['JOD', 'KWD', 'BHD', 'OMR', 'TND']);

/**
 * Strips control characters, newlines, markdown fences, and prompt-delimiter tokens
 * from user-controlled DB fields before embedding them in LLM JSON context.
 */
export function sanitizeUntrustedLabel(raw: string | null | undefined, maxLen = 64): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/```+/g, '')
    .replace(/<\|[^|]*\|>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function advanceRecurrenceDate(
  dateKey: string,
  frequency: string,
  customDays: number | null,
): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const addDays = (days: number) => {
    const dt = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
    return formatDateKey(dt);
  };
  const addMonths = (months: number) => {
    const targetMonthIndex = m - 1 + months;
    const targetYear = y + Math.floor(targetMonthIndex / 12);
    const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
    const maxDay = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
    const clampedDay = Math.min(d, maxDay);
    return formatDateKey(new Date(Date.UTC(targetYear, normalizedMonth, clampedDay, 12, 0, 0)));
  };

  switch (frequency) {
    case 'daily':
      return addDays(1);
    case 'weekly':
      return addDays(7);
    case 'biweekly':
      return addDays(14);
    case 'monthly':
      return addMonths(1);
    case 'quarterly':
      return addMonths(3);
    case 'yearly':
      return addMonths(12);
    case 'custom_days': {
      const days = customDays && customDays > 0 ? Math.min(365, Math.round(customDays)) : 30;
      return addDays(days);
    }
    default:
      return addMonths(1);
  }
}

function expandScheduledInWindow(
  rules: readonly RecurringRuleRow[],
  occurrences: readonly RecurringOccurrenceRow[],
  startDateKey: string,
  endDateKey: string,
  baseCurrency: string,
  rateMap: Map<string, number>,
): ScheduledCashflowEvent[] {
  const settledKeys = new Set<string>();
  const rescheduledByKey = new Map<string, string>();
  for (const occ of occurrences) {
    if (occ.status === 'confirmed' || occ.status === 'skipped') {
      settledKeys.add(`${occ.recurring_id}::${occ.due_date}`);
    } else if (
      occ.status === 'rescheduled' &&
      typeof occ.rescheduled_to === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(occ.rescheduled_to)
    ) {
      settledKeys.add(`${occ.recurring_id}::${occ.due_date}`);
      rescheduledByKey.set(`${occ.recurring_id}::${occ.due_date}`, occ.rescheduled_to);
    }
  }

  const events: ScheduledCashflowEvent[] = [];
  for (const rule of rules) {
    if (rule.is_paused || (rule.type !== 'expense' && rule.type !== 'income')) continue;
    const baseAmt = convertMinor(rule.amount_minor, rule.currency_code, baseCurrency, rateMap);
    if (baseAmt === null || baseAmt <= 0) continue;

    for (const [key, targetDate] of rescheduledByKey.entries()) {
      if (!key.startsWith(`${rule.id}::`)) continue;
      if (targetDate >= startDateKey && targetDate <= endDateKey) {
        events.push({
          ruleId: rule.id,
          title: sanitizeUntrustedLabel(rule.title, 48) || 'Scheduled bill',
          type: rule.type,
          amountMinor: baseAmt,
          dateKey: targetDate,
        });
      }
    }

    let due = rule.next_due_date;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) continue;
    let guard = 0;

    while (due < startDateKey && guard < 120) {
      const next = advanceRecurrenceDate(due, rule.frequency, rule.custom_interval_days);
      if (next <= due) break;
      due = next;
      guard += 1;
    }

    while (due <= endDateKey && guard < 180) {
      if (rule.end_date && due > rule.end_date) break;
      if (due >= startDateKey && !settledKeys.has(`${rule.id}::${due}`)) {
        events.push({
          ruleId: rule.id,
          title: sanitizeUntrustedLabel(rule.title, 48) || 'Scheduled bill',
          type: rule.type,
          amountMinor: baseAmt,
          dateKey: due,
        });
      }
      const next = advanceRecurrenceDate(due, rule.frequency, rule.custom_interval_days);
      if (next <= due) break;
      due = next;
      guard += 1;
    }
  }

  return events.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

function simulateMonth0DayByDay(params: {
  asOfDate: string;
  year: number;
  month: number;
  currentDay: number;
  daysInMonth: number;
  startingCashMinor: number;
  extraNetTodayMinor: number;
  projectedDailyVariableMinor: number;
  scheduledEvents: readonly ScheduledCashflowEvent[];
}) {
  const {
    asOfDate,
    year,
    month,
    currentDay,
    daysInMonth,
    startingCashMinor,
    extraNetTodayMinor,
    projectedDailyVariableMinor,
    scheduledEvents,
  } = params;

  const eventsByDay = new Map<string, ScheduledCashflowEvent[]>();
  for (const ev of scheduledEvents) {
    const arr = eventsByDay.get(ev.dateKey) ?? [];
    arr.push(ev);
    eventsByDay.set(ev.dateKey, arr);
  }

  let balance = startingCashMinor + extraNetTodayMinor;
  let lowestBalanceMinor = balance;
  let lowestBalanceDate = asOfDate;
  let firstNegativeDate: string | null = balance < 0 ? asOfDate : null;
  let triggerBill: ScheduledCashflowEvent | null = null;
  let projectedVariableRemainingMinor = 0;

  for (let day = currentDay; day <= daysInMonth; day += 1) {
    const dateKey = formatDateKey(new Date(Date.UTC(year, month, day, 12, 0, 0)));
    const dayEvents = eventsByDay.get(dateKey);

    if (dayEvents) {
      for (const ev of dayEvents) {
        if (ev.type === 'income') balance += ev.amountMinor;
      }
      for (const ev of dayEvents) {
        if (ev.type === 'expense') {
          const prev = balance;
          balance -= ev.amountMinor;
          if (balance < 0 && firstNegativeDate === null) {
            firstNegativeDate = dateKey;
            triggerBill = ev;
          } else if (prev >= 0 && balance < 0 && triggerBill === null) {
            triggerBill = ev;
          }
        }
      }
    }

    if (day > currentDay && projectedDailyVariableMinor > 0) {
      balance -= projectedDailyVariableMinor;
      projectedVariableRemainingMinor += projectedDailyVariableMinor;
      if (balance < 0 && firstNegativeDate === null) {
        firstNegativeDate = dateKey;
      }
    }

    if (balance < lowestBalanceMinor) {
      lowestBalanceMinor = balance;
      lowestBalanceDate = dateKey;
    }
  }

  // If cash went negative due to combined bills + variable spend, identify the largest bill on or before the dip
  if (firstNegativeDate && !triggerBill) {
    const billsBeforeDip = scheduledEvents
      .filter((ev) => ev.type === 'expense' && ev.dateKey <= firstNegativeDate!)
      .sort((a, b) => b.amountMinor - a.amountMinor);
    triggerBill = billsBeforeDip[0] ?? null;
  }

  return {
    endingCashMinor: balance,
    lowestBalanceMinor,
    lowestBalanceDate,
    firstNegativeDate,
    triggerBill,
    projectedVariableRemainingMinor,
  };
}

export function currencyDecimals(code: string): number {
  const upper = code.toUpperCase();
  if (ZERO_DECIMAL.has(upper)) return 0;
  if (THREE_DECIMAL.has(upper)) return 3;
  return 2;
}

export function formatMinor(amountMinor: number, currencyCode: string): string {
  const code = currencyCode.toUpperCase();
  const dec = currencyDecimals(code);
  const sign = amountMinor < 0 ? '-' : '';
  const major = Math.abs(amountMinor) / Math.pow(10, dec);
  const formattedNum = major.toLocaleString('en-US', {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  });
  if (code === 'USD') return `${sign}$${formattedNum}`;
  if (code === 'EUR') return `${sign}€${formattedNum}`;
  if (code === 'GBP') return `${sign}£${formattedNum}`;
  return `${sign}${formattedNum} ${code}`;
}

function buildRateMap(rows: ExchangeRateRow[]): Map<string, number> {
  const map = new Map<string, number>();
  const sorted = [...rows].sort((a, b) => b.rate_date.localeCompare(a.rate_date));
  for (const r of sorted) {
    const key = `${r.from_currency.toUpperCase()}->${r.to_currency.toUpperCase()}`;
    if (!map.has(key) && Number.isFinite(r.rate) && r.rate > 0) {
      map.set(key, r.rate);
    }
  }
  return map;
}

function resolveRate(
  from: string,
  to: string,
  rates: Map<string, number>,
): number | null {
  const f = from.toUpperCase();
  const t = to.toUpperCase();
  if (f === t) return 1;
  const direct = rates.get(`${f}->${t}`);
  if (direct) return direct;
  const inverse = rates.get(`${t}->${f}`);
  if (inverse && inverse > 0) return 1 / inverse;
  return null;
}

function convertMinor(
  amountMinor: number,
  from: string,
  to: string,
  rates: Map<string, number>,
): number | null {
  const rate = resolveRate(from, to, rates);
  if (rate === null) return null;
  const fromDec = currencyDecimals(from);
  const toDec = currencyDecimals(to);
  const major = amountMinor / Math.pow(10, fromDec);
  return Math.round(major * rate * Math.pow(10, toDec));
}

function txBaseAmount(
  tx: TransactionRow,
  baseCurrency: string,
  rates: Map<string, number>,
): number {
  if (
    tx.converted_base_amount_minor != null &&
    tx.base_currency_code.toUpperCase() === baseCurrency.toUpperCase()
  ) {
    return tx.converted_base_amount_minor;
  }
  if (tx.currency_code.toUpperCase() === baseCurrency.toUpperCase()) {
    return tx.amount_minor;
  }
  return convertMinor(tx.amount_minor, tx.currency_code, baseCurrency, rates) ?? 0;
}

function normalizeToMonthly(
  amountMinor: number,
  frequency: string,
  customDays: number | null,
): number {
  switch (frequency) {
    case 'weekly':
      return Math.round((amountMinor * 52) / 12);
    case 'biweekly':
      return Math.round((amountMinor * 26) / 12);
    case 'quarterly':
      return Math.round(amountMinor / 3);
    case 'yearly':
      return Math.round(amountMinor / 12);
    case 'custom_days': {
      const days = customDays && customDays > 0 ? customDays : 30;
      return Math.round((amountMinor * 30) / days);
    }
    default:
      return amountMinor;
  }
}

async function queryRest<T>(
  ctx: SupabaseAuthContext,
  pathAndQuery: string,
): Promise<T[]> {
  const res = await ctx.send(`${ctx.supabaseUrl}/rest/v1/${pathAndQuery}`, {
    method: 'GET',
    headers: {
      authorization: ctx.authorization,
      apikey: ctx.anonKey,
      accept: 'application/json',
    },
    signal: ctx.signal,
    redirect: 'error',
  });
  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    throw new Error(`Supabase query failed (${res.status})`);
  }
  const data = await res.json();
  return Array.isArray(data) ? (data as T[]) : [];
}

function parseIsoDate(dateStr?: string): Date {
  if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  }
  return new Date();
}

function formatYearMonth(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatDateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function resolveRootCategoryId(
  categoryId: string | null,
  categoriesById: Map<string, CategoryRow>,
): string | null {
  if (!categoryId) return null;
  let current = categoriesById.get(categoryId);
  let guard = 0;
  while (current && current.parent_id && guard < 10) {
    const parent = categoriesById.get(current.parent_id);
    if (!parent) break;
    current = parent;
    guard += 1;
  }
  return current?.id ?? categoryId;
}

export async function fetchFinancialBaseline(
  ctx: SupabaseAuthContext,
  options: { preferredBaseCurrency?: string; today?: string },
): Promise<{
  baseline: AdvisorFinancialBaseline;
  categoriesById: Map<string, CategoryRow>;
  rateMap: Map<string, number>;
  scheduledEvents: ScheduledCashflowEvent[];
  lumpyFutureEvents: LumpyFutureEvent[];
}> {
  const now = parseIsoDate(options.today);
  const asOfDate = formatDateKey(now);
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const monthPrefix = formatYearMonth(now);
  const monthStartIso = `${monthPrefix}-01T00:00:00.000Z`;
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const currentDay = now.getUTCDate();
  const daysLeftInMonth = Math.max(0, daysInMonth - currentDay);
  const monthEndKey = `${monthPrefix}-${String(daysInMonth).padStart(2, '0')}`;
  const monthLabel = now.toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

  const ninetyDaysAgo = new Date(now.getTime() - 95 * 86_400_000).toISOString();

  const [
    syncStateRows,
    accounts,
    categories,
    budgets,
    recurringRules,
    recurringOccurrences,
    savingsGoals,
    exchangeRates,
    recentTxs,
    vehicles,
  ] = await Promise.all([
    queryRest<{ base_currency: string | null }>(
      ctx,
      'user_sync_state?select=base_currency&limit=1',
    ).catch(() => []),
    queryRest<AccountRow>(
      ctx,
      'accounts?select=id,name,type,currency_code,current_balance_minor,credit_limit_minor,include_in_net_worth&deleted_at=is.null&is_archived=eq.false&order=sort_order.asc&limit=100',
    ),
    queryRest<CategoryRow>(
      ctx,
      'categories?select=id,name,kind,parent_id&deleted_at=is.null&is_archived=eq.false&limit=300',
    ),
    queryRest<BudgetRow>(
      ctx,
      'budgets?select=id,name,category_id,amount_minor,currency_code,period,start_date,end_date,alert_threshold_pct,rollover_enabled,is_active&deleted_at=is.null&is_active=eq.true&limit=100',
    ),
    queryRest<RecurringRuleRow>(
      ctx,
      'recurring_rules?select=id,title,type,amount_minor,currency_code,category_id,frequency,custom_interval_days,next_due_date,end_date,is_paused,is_subscription&deleted_at=is.null&is_paused=eq.false&limit=150',
    ),
    queryRest<RecurringOccurrenceRow>(
      ctx,
      `recurring_occurrences?select=recurring_id,due_date,status,rescheduled_to&due_date=gte.${encodeURIComponent(monthPrefix + '-01')}&limit=200`,
    ).catch(() => []),
    queryRest<SavingsGoalRow>(
      ctx,
      'savings_goals?select=id,name,target_amount_minor,current_amount_minor,currency_code,target_date,is_completed&deleted_at=is.null&is_archived=eq.false&limit=100',
    ),
    queryRest<ExchangeRateRow>(
      ctx,
      'exchange_rates?select=from_currency,to_currency,rate,rate_date&deleted_at=is.null&order=rate_date.desc&limit=150',
    ).catch(() => []),
    queryRest<TransactionRow>(
      ctx,
      `transactions?select=type,amount_minor,currency_code,base_currency_code,exchange_rate,converted_base_amount_minor,category_id,subcategory_id,merchant,occurred_at,is_excluded_from_reports,recurring_id&deleted_at=is.null&occurred_at=gte.${encodeURIComponent(ninetyDaysAgo)}&order=occurred_at.desc&limit=1000`,
    ),
    queryRest<VehicleRow>(
      ctx,
      'vehicles?select=id,name,make,model,year,current_odometer_km,mileage_unit,next_service_odometer_km,currency_code,next_service_date,next_insurance_date&deleted_at=is.null&is_archived=eq.false&limit=20',
    ).catch(() => []),
  ]);

  const baseCurrency = (
    syncStateRows[0]?.base_currency ||
    options.preferredBaseCurrency ||
    accounts[0]?.currency_code ||
    'USD'
  ).toUpperCase();

  const rateMap = buildRateMap(exchangeRates);
  const categoriesById = new Map(categories.map((c) => [c.id, c]));

  const spendableTypes = new Set(['cash', 'bank', 'debit', 'wallet', 'checking']);
  const liabilityTypes = new Set(['credit', 'credit_card', 'loan', 'debt']);

  let spendableCashMinor = 0;
  let protectedSavingsMinor = 0;
  let otherAssetsMinor = 0;
  let liabilitiesMinor = 0;
  let netWorthAssetsMinor = 0;
  let netWorthLiabilitiesMinor = 0;
  const missingFxSet = new Set<string>();
  const creditAlerts: AdvisorFinancialBaseline['signals']['creditAlerts'] = [];

  const accountSummaries = accounts.map((a) => {
    const baseBal = convertMinor(a.current_balance_minor, a.currency_code, baseCurrency, rateMap);
    if (baseBal === null) missingFxSet.add(a.currency_code.toUpperCase());
    const val = baseBal ?? 0;
    const includeNW = a.include_in_net_worth !== false;

    if (a.type === 'savings') {
      protectedSavingsMinor += Math.max(0, val);
    } else if (liabilityTypes.has(a.type)) {
      if (val < 0) {
        liabilitiesMinor += Math.abs(val);
      } else {
        otherAssetsMinor += val;
      }
    } else if (spendableTypes.has(a.type)) {
      spendableCashMinor += val;
    } else {
      otherAssetsMinor += val;
    }

    if (includeNW && baseBal !== null) {
      if (val >= 0) {
        netWorthAssetsMinor += val;
      } else {
        netWorthLiabilitiesMinor += Math.abs(val);
      }
    }

    const creditLimitMinor =
      liabilityTypes.has(a.type) && typeof a.credit_limit_minor === 'number' && a.credit_limit_minor > 0
        ? a.credit_limit_minor
        : null;
    const creditUtilizationPct =
      creditLimitMinor && a.current_balance_minor < 0
        ? Number(((Math.abs(a.current_balance_minor) / creditLimitMinor) * 100).toFixed(1))
        : null;

    if (creditLimitMinor && creditUtilizationPct !== null && creditUtilizationPct >= 30) {
      creditAlerts.push({
        accountName: sanitizeUntrustedLabel(a.name, 48) || 'Credit Card',
        currency: a.currency_code,
        balanceMinor: Math.abs(a.current_balance_minor),
        formattedBalance: formatMinor(Math.abs(a.current_balance_minor), a.currency_code),
        creditLimitMinor,
        formattedCreditLimit: formatMinor(creditLimitMinor, a.currency_code),
        utilizationPct: creditUtilizationPct,
      });
    }

    return {
      name: sanitizeUntrustedLabel(a.name, 48) || 'Account',
      type: a.type,
      currency: a.currency_code,
      balanceMinor: a.current_balance_minor,
      formattedBalance: formatMinor(a.current_balance_minor, a.currency_code),
      baseBalanceMinor: baseBal,
      formattedBaseBalance: baseBal !== null ? formatMinor(baseBal, baseCurrency) : null,
      ...(!includeNW ? { includeInNetWorth: false } : {}),
      ...(creditLimitMinor !== null
        ? {
            creditLimitMinor,
            formattedCreditLimit: formatMinor(creditLimitMinor, a.currency_code),
            creditUtilizationPct,
          }
        : {}),
      ...(baseBal === null ? { missingExchangeRate: true } : {}),
    };
  });

  const netWorthMinor = netWorthAssetsMinor - netWorthLiabilitiesMinor;

  // This-month, last-month & 3-month aggregates (zero extra DB queries)
  const prevMonthDate = new Date(Date.UTC(year, month - 1, 15));
  const prevMonthPrefix = formatYearMonth(prevMonthDate);
  const prevMonthLabel = prevMonthDate.toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

  let thisMonthIncome = 0;
  let thisMonthExpense = 0;
  let thisMonthVarExpense = 0;
  const thisMonthVarItems: { merchant: string; category: string; amountMinor: number; date: string }[] = [];
  const thisMonthCatTotals = new Map<string, number>();
  const thisMonthRootCatIdTotals = new Map<string, number>();
  const prevMonthCatTotals = new Map<string, number>();
  const thisMonthMerchants = new Map<string, { amountMinor: number; count: number }>();
  const monthlyBuckets = new Map<string, { income: number; expense: number; variableExpense: number }>();

  for (const tx of recentTxs) {
    if (tx.is_excluded_from_reports) continue;
    if (tx.type !== 'expense' && tx.type !== 'income') continue;
    if (
      tx.currency_code.toUpperCase() !== baseCurrency.toUpperCase() &&
      !(tx.converted_base_amount_minor != null && tx.base_currency_code.toUpperCase() === baseCurrency.toUpperCase()) &&
      resolveRate(tx.currency_code, baseCurrency, rateMap) === null
    ) {
      missingFxSet.add(tx.currency_code.toUpperCase());
      continue;
    }
    const amt = txBaseAmount(tx, baseCurrency, rateMap);
    const ym = tx.occurred_at.slice(0, 7);
    const bucket = monthlyBuckets.get(ym) ?? { income: 0, expense: 0, variableExpense: 0 };
    if (tx.type === 'income') {
      bucket.income += amt;
    } else {
      bucket.expense += amt;
      if (!tx.recurring_id) bucket.variableExpense += amt;
    }
    monthlyBuckets.set(ym, bucket);

    if (tx.occurred_at >= monthStartIso) {
      if (tx.type === 'income') {
        thisMonthIncome += amt;
      } else {
        thisMonthExpense += amt;
        const rootCatId = resolveRootCategoryId(tx.category_id, categoriesById);
        if (rootCatId) {
          thisMonthRootCatIdTotals.set(rootCatId, (thisMonthRootCatIdTotals.get(rootCatId) ?? 0) + amt);
        }
        const catName =
          sanitizeUntrustedLabel(
            rootCatId ? categoriesById.get(rootCatId)?.name : null,
            40,
          ) || 'Uncategorized';
        thisMonthCatTotals.set(catName, (thisMonthCatTotals.get(catName) ?? 0) + amt);
        const merchant = sanitizeUntrustedLabel(tx.merchant, 48);
        if (merchant && merchant.toLowerCase() !== 'merchant') {
          const mEntry = thisMonthMerchants.get(merchant) ?? { amountMinor: 0, count: 0 };
          mEntry.amountMinor += amt;
          mEntry.count += 1;
          thisMonthMerchants.set(merchant, mEntry);
        }
        if (!tx.recurring_id && amt > 0) {
          thisMonthVarExpense += amt;
          thisMonthVarItems.push({
            merchant: merchant && merchant.toLowerCase() !== 'merchant' ? merchant : catName,
            category: catName,
            amountMinor: amt,
            date: tx.occurred_at.slice(0, 10),
          });
        }
      }
    } else if (ym === prevMonthPrefix && tx.type === 'expense') {
      const catName =
        sanitizeUntrustedLabel(
          tx.category_id ? categoriesById.get(tx.category_id)?.name : null,
          40,
        ) || 'Uncategorized';
      prevMonthCatTotals.set(catName, (prevMonthCatTotals.get(catName) ?? 0) + amt);
    }
  }

  const topCategories = [...thisMonthCatTotals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([category, amountMinor]) => {
      const prevAmt = prevMonthCatTotals.get(category) ?? 0;
      const deltaPct =
        prevAmt > 0 ? Number((((amountMinor - prevAmt) / prevAmt) * 100).toFixed(1)) : null;
      return {
        category,
        amountMinor,
        formattedAmount: formatMinor(amountMinor, baseCurrency),
        sharePct:
          thisMonthExpense > 0
            ? Number(((amountMinor / thisMonthExpense) * 100).toFixed(1))
            : 0,
        ...(prevAmt > 0 ? { previousMonthMinor: prevAmt, deltaPct } : {}),
      };
    });

  const topMerchants = [...thisMonthMerchants.entries()]
    .sort((a, b) => b[1].amountMinor - a[1].amountMinor)
    .slice(0, 6)
    .map(([merchant, info]) => ({
      merchant,
      amountMinor: info.amountMinor,
      formattedAmount: formatMinor(info.amountMinor, baseCurrency),
      transactionCount: info.count,
      sharePct:
        thisMonthExpense > 0
          ? Number(((info.amountMinor / thisMonthExpense) * 100).toFixed(1))
          : 0,
    }));

  const prevBucket = monthlyBuckets.get(prevMonthPrefix);
  const lastMonthSummary =
    prevBucket && (prevBucket.income > 0 || prevBucket.expense > 0)
      ? {
          monthLabel: prevMonthLabel,
          incomeMinor: prevBucket.income,
          expenseMinor: prevBucket.expense,
          formattedExpense: formatMinor(prevBucket.expense, baseCurrency),
          netSavingsMinor: prevBucket.income - prevBucket.expense,
        }
      : null;

  // Exclude partial current month from monthlyAverages whenever >=1 completed prior month exists
  const completedMonthEntries = [...monthlyBuckets.entries()].filter(
    ([ym, b]) => ym !== monthPrefix && (b.income > 0 || b.expense > 0),
  );
  const useCompletedOnly = completedMonthEntries.length > 0;
  const averageSource = useCompletedOnly
    ? completedMonthEntries.map(([, b]) => b)
    : [...monthlyBuckets.values()].filter((b) => b.income > 0 || b.expense > 0);
  const monthsSampled = Math.max(1, averageSource.length);
  const avgIncomeMinor = Math.round(
    averageSource.reduce((s, m) => s + m.income, 0) / monthsSampled,
  );
  const avgExpenseMinor = Math.round(
    averageSource.reduce((s, m) => s + m.expense, 0) / monthsSampled,
  );

  // Historical vs current daily variable burn pace (excludes recurring/fixed bills like Rent!)
  let histVarDailySum = 0;
  let histVarMonths = 0;
  for (const [ym, b] of completedMonthEntries) {
    if (b.variableExpense <= 0) continue;
    const [by, bm] = ym.split('-').map(Number);
    if (!by || !bm) continue;
    const mDays = new Date(Date.UTC(by, bm, 0)).getUTCDate();
    histVarDailySum += b.variableExpense / Math.max(1, mDays);
    histVarMonths += 1;
  }
  const historicalDailyVariableMinor =
    histVarMonths > 0 ? Math.round(histVarDailySum / histVarMonths) : 0;
  const currentDailyVariableFloat = thisMonthVarExpense / Math.max(1, currentDay);
  const currentDailyVariableMinor = Math.round(currentDailyVariableFloat);

  let projectedDailyVariableMinor: number;
  if (currentDay <= 5 && historicalDailyVariableMinor > 0) {
    const curWeight = currentDay / 7;
    projectedDailyVariableMinor = Math.round(
      currentDailyVariableFloat * curWeight + historicalDailyVariableMinor * (1 - curWeight),
    );
  } else if (thisMonthVarExpense === 0 && historicalDailyVariableMinor > 0) {
    projectedDailyVariableMinor = Math.round(historicalDailyVariableMinor * 0.75);
  } else {
    projectedDailyVariableMinor = currentDailyVariableMinor;
  }

  // Recurring & ALL upcoming occurrences in rest of month (handles weekly/biweekly/custom!)
  let monthlyRecurringExpenseMinor = 0;
  let monthlyRecurringIncomeMinor = 0;
  const lumpyRuleIds = new Set<string>();
  const lumpyMonthlySmoothedByRule = new Map<string, number>();
  const subscriptionList: { title: string; monthlyMinor: number; formattedMonthly: string; frequency: string }[] = [];

  for (const rule of recurringRules) {
    if (rule.type === 'transfer') continue;
    const convAmt = convertMinor(rule.amount_minor, rule.currency_code, baseCurrency, rateMap);
    if (convAmt === null) {
      missingFxSet.add(rule.currency_code.toUpperCase());
      continue;
    }
    const monthlyAmt = normalizeToMonthly(convAmt, rule.frequency, rule.custom_interval_days);
    if (rule.type === 'expense') {
      monthlyRecurringExpenseMinor += monthlyAmt;
      const isLumpy =
        rule.frequency === 'quarterly' ||
        rule.frequency === 'yearly' ||
        (rule.frequency === 'custom_days' && (rule.custom_interval_days ?? 30) > 45);
      if (isLumpy) {
        lumpyRuleIds.add(rule.id);
        lumpyMonthlySmoothedByRule.set(rule.id, monthlyAmt);
      }
      if (rule.is_subscription) {
        subscriptionList.push({
          title: sanitizeUntrustedLabel(rule.title, 48) || 'Subscription',
          monthlyMinor: monthlyAmt,
          formattedMonthly: formatMinor(monthlyAmt, baseCurrency),
          frequency: rule.frequency,
        });
      }
    } else if (rule.type === 'income') {
      monthlyRecurringIncomeMinor += monthlyAmt;
    }
  }

  const scheduledEvents = expandScheduledInWindow(
    recurringRules,
    recurringOccurrences,
    asOfDate,
    monthEndKey,
    baseCurrency,
    rateMap,
  );

  let upcomingBillsThisMonthMinor = 0;
  let upcomingIncomeThisMonthMinor = 0;
  const upcomingBills: { title: string; amountMinor: number; formattedAmount: string; dueDate: string }[] = [];
  for (const ev of scheduledEvents) {
    if (ev.type === 'expense') {
      upcomingBillsThisMonthMinor += ev.amountMinor;
      upcomingBills.push({
        title: ev.title,
        amountMinor: ev.amountMinor,
        formattedAmount: formatMinor(ev.amountMinor, baseCurrency),
        dueDate: ev.dateKey,
      });
    } else {
      upcomingIncomeThisMonthMinor += ev.amountMinor;
    }
  }

  // Exact day-by-day rest-of-month runway
  const month0Sim = simulateMonth0DayByDay({
    asOfDate,
    year,
    month,
    currentDay,
    daysInMonth,
    startingCashMinor: spendableCashMinor,
    extraNetTodayMinor: 0,
    projectedDailyVariableMinor,
    scheduledEvents,
  });

  const threeDaysVar = Math.round(projectedDailyVariableMinor * 3);
  const tenPctCash = Math.max(0, Math.round(spendableCashMinor * 0.1));
  const safetyBufferMinor =
    spendableCashMinor > 0 ? Math.min(threeDaysVar, tenPctCash > 0 ? tenPctCash : threeDaysVar) : 0;
  const cashBottleneck = Math.min(month0Sim.endingCashMinor, month0Sim.lowestBalanceMinor);
  const safeToSpendMinor = Math.max(0, cashBottleneck - safetyBufferMinor);

  // Anomalies (large one-off variable expenses this month)
  const anomalies: AdvisorFinancialBaseline['signals']['anomalies'] = [];
  if (thisMonthVarItems.length >= 3 && thisMonthVarExpense > 0) {
    const sorted = thisMonthVarItems.map((i) => i.amountMinor).sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median =
      sorted.length % 2 === 1 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
    const minAnomalyMinor = Math.round(25 * Math.pow(10, currencyDecimals(baseCurrency)));
    if (median > 0) {
      for (const item of thisMonthVarItems) {
        const ratio = item.amountMinor / median;
        const sharePct = (item.amountMinor / thisMonthVarExpense) * 100;
        if (
          item.amountMinor >= minAnomalyMinor &&
          ((ratio >= 2.5 && sharePct >= 15) || (ratio >= 4 && sharePct >= 12))
        ) {
          anomalies.push({
            merchant: item.merchant,
            category: item.category,
            amountMinor: item.amountMinor,
            formattedAmount: formatMinor(item.amountMinor, baseCurrency),
            date: item.date,
            shareOfVariablePct: Number(sharePct.toFixed(1)),
            ratioToMedian: Number(ratio.toFixed(1)),
          });
        }
      }
      anomalies.sort((a, b) => b.amountMinor - a.amountMinor);
      anomalies.splice(3);
    }
  }

  // Budget status (respecting weekly, custom, monthly periods, alert_threshold_pct, and subcategory rollup)
  const weekStartMs = now.getTime() - 6 * 86_400_000;
  const weekStartKey = formatDateKey(new Date(weekStartMs));
  const budgetSummaries = budgets.map((b) => {
    const rootBudgetCatId = resolveRootCategoryId(b.category_id, categoriesById);
    const catName = b.category_id
      ? (sanitizeUntrustedLabel(categoriesById.get(b.category_id)?.name, 40) || null)
      : null;

    let spentBase = 0;
    let periodTotalDays = daysInMonth;
    let periodElapsedDays = Math.max(1, currentDay);

    if (b.period === 'weekly') {
      periodTotalDays = 7;
      periodElapsedDays = 7;
      for (const tx of recentTxs) {
        if (tx.is_excluded_from_reports || tx.type !== 'expense') continue;
        const dKey = tx.occurred_at.slice(0, 10);
        if (dKey < weekStartKey || dKey > asOfDate) continue;
        if (rootBudgetCatId) {
          const txRoot = resolveRootCategoryId(tx.category_id, categoriesById);
          if (txRoot !== rootBudgetCatId && tx.category_id !== b.category_id) continue;
        }
        spentBase += txBaseAmount(tx, baseCurrency, rateMap);
      }
    } else if (b.period === 'custom' && b.start_date && b.end_date) {
      const sDate = parseIsoDate(b.start_date);
      const eDate = parseIsoDate(b.end_date);
      periodTotalDays = Math.max(1, Math.round((eDate.getTime() - sDate.getTime()) / 86_400_000) + 1);
      periodElapsedDays = Math.max(
        1,
        Math.min(periodTotalDays, Math.round((now.getTime() - sDate.getTime()) / 86_400_000) + 1),
      );
      for (const tx of recentTxs) {
        if (tx.is_excluded_from_reports || tx.type !== 'expense') continue;
        const dKey = tx.occurred_at.slice(0, 10);
        if (dKey < b.start_date || dKey > b.end_date) continue;
        if (rootBudgetCatId) {
          const txRoot = resolveRootCategoryId(tx.category_id, categoriesById);
          if (txRoot !== rootBudgetCatId && tx.category_id !== b.category_id) continue;
        }
        spentBase += txBaseAmount(tx, baseCurrency, rateMap);
      }
    } else {
      spentBase = rootBudgetCatId
        ? (thisMonthRootCatIdTotals.get(rootBudgetCatId) ?? 0)
        : thisMonthExpense;
    }

    const spentInBudgetCur = convertMinor(spentBase, baseCurrency, b.currency_code, rateMap);
    const safeName = sanitizeUntrustedLabel(b.name, 48) || 'Budget';
    if (spentInBudgetCur === null) {
      missingFxSet.add(b.currency_code.toUpperCase());
      return {
        name: safeName,
        category: catName,
        currency: b.currency_code,
        spentMinor: null,
        formattedSpent: null,
        limitMinor: b.amount_minor,
        formattedLimit: formatMinor(b.amount_minor, b.currency_code),
        remainingMinor: null,
        utilizationPct: null,
        projectedUtilizationPct: null,
        health: 'missing_rate' as const,
      };
    }
    const pct =
      b.amount_minor > 0 ? Number(((spentInBudgetCur / b.amount_minor) * 100).toFixed(1)) : 0;
    const projectedSpend = Math.round((spentInBudgetCur / periodElapsedDays) * periodTotalDays);
    const projectedPct =
      b.amount_minor > 0 ? Number(((projectedSpend / b.amount_minor) * 100).toFixed(1)) : 0;
    const alertThreshold =
      typeof b.alert_threshold_pct === 'number' && b.alert_threshold_pct > 0
        ? b.alert_threshold_pct
        : 80;
    const health: 'healthy' | 'approaching' | 'exceeded' =
      pct >= 100 ? 'exceeded' : pct >= alertThreshold ? 'approaching' : 'healthy';
    return {
      name: safeName,
      category: catName,
      currency: b.currency_code,
      spentMinor: spentInBudgetCur,
      formattedSpent: formatMinor(spentInBudgetCur, b.currency_code),
      limitMinor: b.amount_minor,
      formattedLimit: formatMinor(b.amount_minor, b.currency_code),
      remainingMinor: b.amount_minor - spentInBudgetCur,
      utilizationPct: pct,
      projectedUtilizationPct: projectedPct,
      health,
    };
  });

  let totalRequiredGoalMonthlyMinor = 0;
  const goalSummaries = savingsGoals
    .filter((g) => !g.is_completed)
    .map((g) => {
      const remainingMinor = Math.max(0, g.target_amount_minor - g.current_amount_minor);
      let monthsUntilTarget: number | null = null;
      let requiredMonthlyMinor: number | null = null;
      if (g.target_date && /^\d{4}-\d{2}-\d{2}$/.test(g.target_date) && remainingMinor > 0) {
        const target = parseIsoDate(g.target_date);
        const rawMonths =
          (target.getUTCFullYear() - year) * 12 +
          (target.getUTCMonth() - month) +
          (target.getUTCDate() - currentDay) / 30;
        monthsUntilTarget = Number(Math.max(0.5, rawMonths).toFixed(1));
        requiredMonthlyMinor = Math.ceil(remainingMinor / Math.max(1, monthsUntilTarget));
        const reqBase = convertMinor(requiredMonthlyMinor, g.currency_code, baseCurrency, rateMap);
        if (reqBase !== null) totalRequiredGoalMonthlyMinor += reqBase;
      }
      return {
        name: sanitizeUntrustedLabel(g.name, 48) || 'Savings Goal',
        currency: g.currency_code,
        currentMinor: g.current_amount_minor,
        formattedCurrent: formatMinor(g.current_amount_minor, g.currency_code),
        targetMinor: g.target_amount_minor,
        formattedTarget: formatMinor(g.target_amount_minor, g.currency_code),
        remainingMinor,
        formattedRemaining: formatMinor(remainingMinor, g.currency_code),
        progressPct:
          g.target_amount_minor > 0
            ? Number(((g.current_amount_minor / g.target_amount_minor) * 100).toFixed(1))
            : 0,
        targetDate: g.target_date,
        monthsUntilTarget,
        requiredMonthlyMinor,
        formattedRequiredMonthly:
          requiredMonthlyMinor !== null ? formatMinor(requiredMonthlyMinor, g.currency_code) : null,
      };
    });

  const exchangeRateSummary: Record<string, number> = {};
  for (const [k, v] of rateMap.entries()) {
    exchangeRateSummary[k] = v;
  }

  const netSavingsThisMonth = thisMonthIncome - thisMonthExpense;
  const avgDailyExpenseMinor = Math.round(thisMonthExpense / Math.max(1, currentDay));
  const projectedMonthIncomeMinor = thisMonthIncome + upcomingIncomeThisMonthMinor;
  const projectedMonthExpenseMinor =
    thisMonthExpense + upcomingBillsThisMonthMinor + month0Sim.projectedVariableRemainingMinor;
  const projectedMonthNetMinor = projectedMonthIncomeMinor - projectedMonthExpenseMinor;
  const monthElapsedPct = Number(((currentDay / daysInMonth) * 100).toFixed(1));
  const velocityDeltaPct =
    historicalDailyVariableMinor > 0 && currentDay >= 2
      ? Number(
          (
            ((currentDailyVariableFloat - historicalDailyVariableMinor) /
              historicalDailyVariableMinor) *
            100
          ).toFixed(1),
        )
      : null;
  const projectedVsLastMonthPct =
    lastMonthSummary && lastMonthSummary.expenseMinor > 0
      ? Number(
          (
            ((projectedMonthExpenseMinor - lastMonthSummary.expenseMinor) /
              lastMonthSummary.expenseMinor) *
            100
          ).toFixed(1),
        )
      : null;

  // Lumpy future bills (next 12 months for simulation, next 90 days for proactive renewals)
  const ninetyDaysOutKey = formatDateKey(new Date(now.getTime() + 90 * 86_400_000));
  const twelveMonthsOutKey = formatDateKey(new Date(Date.UTC(year, month + 12, currentDay, 12, 0, 0)));
  const lumpyFutureEvents: LumpyFutureEvent[] = [];
  const upcomingRenewals: AdvisorFinancialBaseline['signals']['upcomingRenewals'] = [];

  if (lumpyRuleIds.size > 0) {
    const lumpyRules = recurringRules.filter((r) => lumpyRuleIds.has(r.id));
    const expandedLumpy = expandScheduledInWindow(
      lumpyRules,
      recurringOccurrences,
      asOfDate,
      twelveMonthsOutKey,
      baseCurrency,
      rateMap,
    );
    for (const ev of expandedLumpy) {
      if (ev.type !== 'expense') continue;
      const evDate = parseIsoDate(ev.dateKey);
      const monthOffset = (evDate.getUTCFullYear() - year) * 12 + (evDate.getUTCMonth() - month);
      if (monthOffset >= 1 && monthOffset <= 12) {
        lumpyFutureEvents.push({
          ruleId: ev.ruleId,
          title: ev.title,
          dateKey: ev.dateKey,
          monthOffset,
          amountMinor: ev.amountMinor,
          smoothedMonthlyMinor: lumpyMonthlySmoothedByRule.get(ev.ruleId) ?? 0,
        });
      }
      if (ev.dateKey <= ninetyDaysOutKey) {
        const daysUntil = Math.max(0, Math.round((evDate.getTime() - now.getTime()) / 86_400_000));
        upcomingRenewals.push({
          kind: 'lumpy_bill',
          title: ev.title,
          date: ev.dateKey,
          daysUntil,
          amountMinor: ev.amountMinor,
          formattedAmount: formatMinor(ev.amountMinor, baseCurrency),
        });
      }
    }
  }

  for (const v of vehicles) {
    const vName = sanitizeUntrustedLabel(v.name, 40) || 'Vehicle';
    const addRenewal = (dateStr: string | null, kind: 'vehicle_service' | 'vehicle_insurance', suffix: string) => {
      if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return;
      if (dateStr < asOfDate || dateStr > ninetyDaysOutKey) return;
      const d = parseIsoDate(dateStr);
      const daysUntil = Math.max(0, Math.round((d.getTime() - now.getTime()) / 86_400_000));
      upcomingRenewals.push({
        kind,
        title: `${vName} ${suffix}`,
        date: dateStr,
        daysUntil,
        amountMinor: null,
        formattedAmount: null,
      });
    };
    addRenewal(v.next_service_date, 'vehicle_service', 'service');
    addRenewal(v.next_insurance_date, 'vehicle_insurance', 'insurance renewal');
  }
  upcomingRenewals.sort((a, b) => a.date.localeCompare(b.date));
  creditAlerts.sort((a, b) => b.utilizationPct - a.utilizationPct);

  const projectedMonthlyVarEst = Math.round(projectedDailyVariableMinor * 30);
  const estMonthlyExpForEf =
    monthlyRecurringExpenseMinor > 0
      ? Math.max(monthlyRecurringExpenseMinor + projectedMonthlyVarEst, Math.round(avgExpenseMinor * 0.9))
      : Math.max(avgExpenseMinor, projectedMonthlyVarEst);
  const emergencyFundMonths =
    estMonthlyExpForEf > 0
      ? Number((Math.max(0, spendableCashMinor + protectedSavingsMinor) / estMonthlyExpForEf).toFixed(1))
      : null;

  const baseline: AdvisorFinancialBaseline = {
    asOfDate,
    baseCurrency,
    monthLabel,
    daysLeftInMonth,
    isEmptyLedger: accounts.length === 0 && recentTxs.length === 0,
    balances: {
      spendableCashMinor,
      formattedSpendableCash: formatMinor(spendableCashMinor, baseCurrency),
      protectedSavingsMinor,
      formattedProtectedSavings: formatMinor(protectedSavingsMinor, baseCurrency),
      otherAssetsMinor,
      liabilitiesMinor,
      netWorthMinor,
      formattedNetWorth: formatMinor(netWorthMinor, baseCurrency),
      accounts: accountSummaries,
    },
    thisMonth: {
      incomeMinor: thisMonthIncome,
      formattedIncome: formatMinor(thisMonthIncome, baseCurrency),
      expenseMinor: thisMonthExpense,
      formattedExpense: formatMinor(thisMonthExpense, baseCurrency),
      variableExpenseMinor: thisMonthVarExpense,
      formattedVariableExpense: formatMinor(thisMonthVarExpense, baseCurrency),
      netSavingsMinor: netSavingsThisMonth,
      formattedNetSavings: formatMinor(netSavingsThisMonth, baseCurrency),
      savingsRatePct:
        thisMonthIncome > 0
          ? Number(((netSavingsThisMonth / thisMonthIncome) * 100).toFixed(1))
          : null,
      averageDailyExpenseMinor: avgDailyExpenseMinor,
      formattedAvgDailyExpense: formatMinor(avgDailyExpenseMinor, baseCurrency),
      currentDailyVariableMinor,
      formattedCurrentDailyVariable: formatMinor(currentDailyVariableMinor, baseCurrency),
      projectedDailyVariableMinor,
      formattedProjectedDailyVariable: formatMinor(projectedDailyVariableMinor, baseCurrency),
      topCategories,
      topMerchants,
    },
    lastMonth: lastMonthSummary,
    monthlyAverages: {
      monthsSampled,
      completedMonthsOnly: useCompletedOnly,
      avgIncomeMinor,
      avgExpenseMinor,
      avgNetSavingsMinor: avgIncomeMinor - avgExpenseMinor,
    },
    signals: {
      monthElapsedPct,
      historicalDailyVariableMinor,
      formattedHistoricalDailyVariable: formatMinor(historicalDailyVariableMinor, baseCurrency),
      velocityDeltaPct,
      projectedMonthIncomeMinor,
      formattedProjectedMonthIncome: formatMinor(projectedMonthIncomeMinor, baseCurrency),
      projectedMonthExpenseMinor,
      formattedProjectedMonthExpense: formatMinor(projectedMonthExpenseMinor, baseCurrency),
      projectedMonthNetMinor,
      formattedProjectedMonthNet: formatMinor(projectedMonthNetMinor, baseCurrency),
      projectedVsLastMonthPct,
      totalRequiredGoalMonthlyMinor,
      formattedTotalRequiredGoalMonthly: formatMinor(totalRequiredGoalMonthlyMinor, baseCurrency),
      emergencyFundMonths,
      missingFxCurrencies: [...missingFxSet],
      creditAlerts: creditAlerts.slice(0, 5),
      upcomingRenewals: upcomingRenewals.slice(0, 8),
      anomalies,
      dataTruncated: recentTxs.length >= 1000,
    },
    runway: {
      endingCashMinor: month0Sim.endingCashMinor,
      formattedEndingCash: formatMinor(month0Sim.endingCashMinor, baseCurrency),
      lowestBalanceMinor: month0Sim.lowestBalanceMinor,
      formattedLowestBalance: formatMinor(month0Sim.lowestBalanceMinor, baseCurrency),
      lowestBalanceDate: month0Sim.lowestBalanceDate,
      firstNegativeDate: month0Sim.firstNegativeDate,
      triggerBill: month0Sim.triggerBill
        ? {
            title: month0Sim.triggerBill.title,
            amountMinor: month0Sim.triggerBill.amountMinor,
            formattedAmount: formatMinor(month0Sim.triggerBill.amountMinor, baseCurrency),
            dueDate: month0Sim.triggerBill.dateKey,
          }
        : null,
      projectedVariableRemainingMinor: month0Sim.projectedVariableRemainingMinor,
      formattedProjectedVariableRemaining: formatMinor(
        month0Sim.projectedVariableRemainingMinor,
        baseCurrency,
      ),
      safetyBufferMinor,
      safeToSpendMinor,
      formattedSafeToSpend: formatMinor(safeToSpendMinor, baseCurrency),
    },
    recurring: {
      monthlyExpenseMinor: monthlyRecurringExpenseMinor,
      monthlyIncomeMinor: monthlyRecurringIncomeMinor,
      upcomingBillsThisMonthMinor,
      upcomingIncomeThisMonthMinor,
      upcomingBills: upcomingBills.slice(0, 15),
      topSubscriptions: subscriptionList
        .sort((a, b) => b.monthlyMinor - a.monthlyMinor)
        .slice(0, 8),
    },
    budgets: budgetSummaries,
    savingsGoals: goalSummaries,
    exchangeRates: exchangeRateSummary,
  };

  return { baseline, categoriesById, rateMap, scheduledEvents, lumpyFutureEvents };
}

export async function runAdvisorTool(
  toolName: string,
  args: Record<string, unknown>,
  ctx: SupabaseAuthContext,
  baseline: AdvisorFinancialBaseline,
  categoriesById: Map<string, CategoryRow>,
  rateMap: Map<string, number>,
  scheduledEvents: readonly ScheduledCashflowEvent[] = [],
  lumpyFutureEvents: readonly LumpyFutureEvent[] = [],
): Promise<Record<string, unknown>> {
  if (toolName === 'query_spending_history') {
    const monthsBack = Math.min(12, Math.max(1, Number(args.monthsBack) || 6));
    const categoryFilter =
      typeof args.categoryName === 'string' ? args.categoryName.trim().toLowerCase().slice(0, 60) : '';
    const merchantFilter =
      typeof args.merchantQuery === 'string' ? args.merchantQuery.trim().toLowerCase().slice(0, 60) : '';

    const since = new Date(
      parseIsoDate(baseline.asOfDate).getTime() - monthsBack * 31 * 86_400_000,
    ).toISOString();

    const rows = await queryRest<TransactionRow>(
      ctx,
      `transactions?select=type,amount_minor,currency_code,base_currency_code,exchange_rate,converted_base_amount_minor,category_id,subcategory_id,merchant,occurred_at,is_excluded_from_reports&deleted_at=is.null&type=eq.expense&occurred_at=gte.${encodeURIComponent(since)}&order=occurred_at.desc&limit=1000`,
    );

    const byMonth = new Map<string, number>();
    const byMerchant = new Map<string, number>();
    let totalMinor = 0;
    let count = 0;

    for (const tx of rows) {
      if (tx.is_excluded_from_reports) continue;
      const catName = (tx.category_id && categoriesById.get(tx.category_id)?.name) || '';
      const subName = (tx.subcategory_id && categoriesById.get(tx.subcategory_id)?.name) || '';
      if (
        categoryFilter &&
        !catName.toLowerCase().includes(categoryFilter) &&
        !subName.toLowerCase().includes(categoryFilter)
      ) {
        continue;
      }
      if (merchantFilter && !tx.merchant.toLowerCase().includes(merchantFilter)) {
        continue;
      }
      const amt = txBaseAmount(tx, baseline.baseCurrency, rateMap);
      totalMinor += amt;
      count += 1;
      const ym = tx.occurred_at.slice(0, 7);
      byMonth.set(ym, (byMonth.get(ym) ?? 0) + amt);
      const safeMerchant = sanitizeUntrustedLabel(tx.merchant, 48) || 'Merchant';
      byMerchant.set(safeMerchant, (byMerchant.get(safeMerchant) ?? 0) + amt);
    }

    return {
      currency: baseline.baseCurrency,
      monthsBack,
      matchingCount: count,
      truncated: rows.length >= 1000,
      totalMinor,
      formattedTotal: formatMinor(totalMinor, baseline.baseCurrency),
      monthlyAverageMinor: Math.round(totalMinor / monthsBack),
      formattedMonthlyAverage: formatMinor(Math.round(totalMinor / monthsBack), baseline.baseCurrency),
      byMonth: [...byMonth.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([month, amountMinor]) => ({ month, amountMinor, formattedAmount: formatMinor(amountMinor, baseline.baseCurrency) })),
      topMerchants: [...byMerchant.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([merchant, amountMinor]) => ({ merchant, amountMinor, formattedAmount: formatMinor(amountMinor, baseline.baseCurrency) })),
    };
  }

  if (toolName === 'get_cashflow_trends') {
    const monthsBack = Math.min(12, Math.max(1, Number(args.monthsBack) || 6));
    const tagFilter =
      typeof args.tag === 'string' ? args.tag.trim().toLowerCase().replace(/^#/, '').slice(0, 40) : '';
    const since = new Date(
      parseIsoDate(baseline.asOfDate).getTime() - monthsBack * 31 * 86_400_000,
    ).toISOString();

    const rows = await queryRest<TransactionRow>(
      ctx,
      `transactions?select=type,amount_minor,currency_code,base_currency_code,exchange_rate,converted_base_amount_minor,category_id,subcategory_id,merchant,tags_json,occurred_at,is_excluded_from_reports&deleted_at=is.null&occurred_at=gte.${encodeURIComponent(since)}&order=occurred_at.desc&limit=1000`,
    );

    const byMonth = new Map<string, { income: number; expense: number }>();
    const byCategory = new Map<string, number>();
    let totalIncomeMinor = 0;
    let totalExpenseMinor = 0;
    let matchingCount = 0;

    for (const tx of rows) {
      if (tx.is_excluded_from_reports) continue;
      if (tx.type !== 'expense' && tx.type !== 'income') continue;
      if (tagFilter) {
        let tags: string[] = [];
        try {
          const parsed = tx.tags_json ? JSON.parse(tx.tags_json) : [];
          if (Array.isArray(parsed)) tags = parsed.map((t) => String(t).toLowerCase());
        } catch {
          tags = [];
        }
        if (!tags.some((t) => t.includes(tagFilter))) continue;
      }
      const amt = txBaseAmount(tx, baseline.baseCurrency, rateMap);
      matchingCount += 1;
      const ym = tx.occurred_at.slice(0, 7);
      const bucket = byMonth.get(ym) ?? { income: 0, expense: 0 };
      if (tx.type === 'income') {
        bucket.income += amt;
        totalIncomeMinor += amt;
      } else {
        bucket.expense += amt;
        totalExpenseMinor += amt;
        const rootId = resolveRootCategoryId(tx.category_id, categoriesById);
        const catName =
          sanitizeUntrustedLabel(rootId ? categoriesById.get(rootId)?.name : null, 40) ||
          'Uncategorized';
        byCategory.set(catName, (byCategory.get(catName) ?? 0) + amt);
      }
      byMonth.set(ym, bucket);
    }

    const monthlySeries = [...byMonth.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, m]) => {
        const net = m.income - m.expense;
        const savingsRatePct = m.income > 0 ? Number(((net / m.income) * 100).toFixed(1)) : null;
        return {
          month,
          incomeMinor: m.income,
          formattedIncome: formatMinor(m.income, baseline.baseCurrency),
          expenseMinor: m.expense,
          formattedExpense: formatMinor(m.expense, baseline.baseCurrency),
          netMinor: net,
          formattedNet: formatMinor(net, baseline.baseCurrency),
          savingsRatePct,
        };
      });

    // Compare first half vs second half of completed months for expense trend
    let expenseTrend: 'rising' | 'falling' | 'stable' | 'insufficient_data' = 'insufficient_data';
    if (monthlySeries.length >= 3) {
      const completed = monthlySeries.slice(0, -1);
      if (completed.length >= 2) {
        const mid = Math.floor(completed.length / 2);
        const earlyAvg = completed.slice(0, mid).reduce((s, m) => s + m.expenseMinor, 0) / Math.max(1, mid);
        const lateAvg =
          completed.slice(mid).reduce((s, m) => s + m.expenseMinor, 0) /
          Math.max(1, completed.length - mid);
        if (earlyAvg > 0) {
          const pctChange = ((lateAvg - earlyAvg) / earlyAvg) * 100;
          expenseTrend = pctChange >= 10 ? 'rising' : pctChange <= -10 ? 'falling' : 'stable';
        }
      }
    }

    return {
      currency: baseline.baseCurrency,
      monthsBack,
      ...(tagFilter ? { tagFilter } : {}),
      matchingCount,
      truncated: rows.length >= 1000,
      totalIncomeMinor,
      formattedTotalIncome: formatMinor(totalIncomeMinor, baseline.baseCurrency),
      totalExpenseMinor,
      formattedTotalExpense: formatMinor(totalExpenseMinor, baseline.baseCurrency),
      totalNetMinor: totalIncomeMinor - totalExpenseMinor,
      formattedTotalNet: formatMinor(totalIncomeMinor - totalExpenseMinor, baseline.baseCurrency),
      expenseTrend,
      monthlySeries,
      topCategories: [...byCategory.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([category, amountMinor]) => ({
          category,
          amountMinor,
          formattedAmount: formatMinor(amountMinor, baseline.baseCurrency),
        })),
    };
  }

  if (toolName === 'get_vehicle_costs') {
    const monthsBack = Math.min(12, Math.max(1, Number(args.monthsBack) || 12));
    const since = new Date(
      parseIsoDate(baseline.asOfDate).getTime() - monthsBack * 31 * 86_400_000,
    ).toISOString();

    const [vehicles, txs] = await Promise.all([
      queryRest<VehicleRow>(
        ctx,
        'vehicles?select=id,name,make,model,year,current_odometer_km,mileage_unit,next_service_odometer_km,currency_code,next_service_date,next_insurance_date&deleted_at=is.null&is_archived=eq.false&limit=20',
      ),
      queryRest<TransactionRow>(
        ctx,
        `transactions?select=type,amount_minor,currency_code,base_currency_code,exchange_rate,converted_base_amount_minor,category_id,subcategory_id,merchant,occurred_at,is_excluded_from_reports,vehicle_id,vehicle_expense_kind,fuel_liters,odometer_km&deleted_at=is.null&vehicle_id=not.is.null&occurred_at=gte.${encodeURIComponent(since)}&limit=300`,
      ),
    ]);

    return {
      currency: baseline.baseCurrency,
      monthsBack,
      vehicles: vehicles.map((v) => {
        let fuelMinor = 0;
        let maintenanceMinor = 0;
        let insuranceMinor = 0;
        let otherMinor = 0;
        let fuelLiters = 0;
        for (const tx of txs) {
          if (tx.vehicle_id !== v.id || tx.is_excluded_from_reports) continue;
          const amt = txBaseAmount(tx, baseline.baseCurrency, rateMap);
          if (tx.vehicle_expense_kind === 'fuel') {
            fuelMinor += amt;
            if (typeof tx.fuel_liters === 'number' && tx.fuel_liters > 0) fuelLiters += tx.fuel_liters;
          } else if (tx.vehicle_expense_kind === 'maintenance') maintenanceMinor += amt;
          else if (tx.vehicle_expense_kind === 'insurance') insuranceMinor += amt;
          else otherMinor += amt;
        }
        const totalMinor = fuelMinor + maintenanceMinor + insuranceMinor + otherMinor;
        return {
          name: sanitizeUntrustedLabel(v.name, 48) || 'Vehicle',
          make: sanitizeUntrustedLabel(v.make, 32),
          model: sanitizeUntrustedLabel(v.model, 32),
          year: v.year,
          currentOdometerKm: v.current_odometer_km,
          mileageUnit: v.mileage_unit ?? 'km',
          nextServiceOdometerKm: v.next_service_odometer_km ?? null,
          nextServiceDate: v.next_service_date,
          nextInsuranceDate: v.next_insurance_date,
          totalMinor,
          formattedTotal: formatMinor(totalMinor, baseline.baseCurrency),
          monthlyAvgMinor: Math.round(totalMinor / monthsBack),
          formattedMonthlyAvg: formatMinor(Math.round(totalMinor / monthsBack), baseline.baseCurrency),
          fuelMinor,
          formattedFuel: formatMinor(fuelMinor, baseline.baseCurrency),
          fuelLiters: Number(fuelLiters.toFixed(1)),
          maintenanceMinor,
          formattedMaintenance: formatMinor(maintenanceMinor, baseline.baseCurrency),
          insuranceMinor,
          formattedInsurance: formatMinor(insuranceMinor, baseline.baseCurrency),
          otherMinor,
          formattedOther: formatMinor(otherMinor, baseline.baseCurrency),
        };
      }),
    };
  }

  if (toolName === 'get_goal_contributions') {
    const goalNameFilter =
      typeof args.goalName === 'string' ? args.goalName.trim().toLowerCase().slice(0, 60) : '';
    const [goals, contribs] = await Promise.all([
      queryRest<SavingsGoalRow>(
        ctx,
        'savings_goals?select=id,name,target_amount_minor,current_amount_minor,currency_code,target_date,is_completed&deleted_at=is.null&is_archived=eq.false&limit=50',
      ),
      queryRest<GoalContributionRow>(
        ctx,
        'goal_contributions?select=goal_id,amount_minor,currency_code,occurred_at&deleted_at=is.null&order=occurred_at.desc&limit=100',
      ),
    ]);

    const filteredGoals = goalNameFilter
      ? goals.filter((g) => g.name.toLowerCase().includes(goalNameFilter))
      : goals;
    const filteredGoalIds = new Set(filteredGoals.map((g) => g.id));
    const goalNameMap = new Map(
      goals.map((g) => [g.id, sanitizeUntrustedLabel(g.name, 48) || 'Goal']),
    );
    const goalCurMap = new Map(goals.map((g) => [g.id, g.currency_code]));
    const filteredContribs = goalNameFilter
      ? contribs.filter((c) => filteredGoalIds.has(c.goal_id))
      : contribs;

    const ninetyDaysAgoMs = parseIsoDate(baseline.asOfDate).getTime() - 90 * 86_400_000;
    let last90DaysBaseTotal = 0;
    for (const c of filteredContribs) {
      if (c.amount_minor <= 0) continue;
      const ts = Date.parse(c.occurred_at);
      if (!Number.isFinite(ts) || ts < ninetyDaysAgoMs) continue;
      const cur = c.currency_code ?? goalCurMap.get(c.goal_id) ?? baseline.baseCurrency;
      const conv = convertMinor(c.amount_minor, cur, baseline.baseCurrency, rateMap);
      if (conv !== null) last90DaysBaseTotal += conv;
    }
    const recentMonthlyPaceMinor = Math.round(last90DaysBaseTotal / 3);

    return {
      currency: baseline.baseCurrency,
      recentMonthlyContributionPaceMinor: recentMonthlyPaceMinor,
      formattedRecentMonthlyPace: formatMinor(recentMonthlyPaceMinor, baseline.baseCurrency),
      goals: filteredGoals.map((g) => ({
        name: sanitizeUntrustedLabel(g.name, 48) || 'Goal',
        currency: g.currency_code,
        currentMinor: g.current_amount_minor,
        formattedCurrent: formatMinor(g.current_amount_minor, g.currency_code),
        targetMinor: g.target_amount_minor,
        formattedTarget: formatMinor(g.target_amount_minor, g.currency_code),
        remainingMinor: Math.max(0, g.target_amount_minor - g.current_amount_minor),
        formattedRemaining: formatMinor(Math.max(0, g.target_amount_minor - g.current_amount_minor), g.currency_code),
        targetDate: g.target_date,
        isCompleted: g.is_completed,
      })),
      recentContributions: filteredContribs.slice(0, 20).map((c) => {
        const cur = c.currency_code ?? goalCurMap.get(c.goal_id) ?? baseline.baseCurrency;
        return {
          goalName: goalNameMap.get(c.goal_id) ?? 'Goal',
          currency: cur,
          amountMinor: c.amount_minor,
          formattedAmount: formatMinor(c.amount_minor, cur),
          occurredAt: c.occurred_at.slice(0, 10),
        };
      }),
    };
  }

  if (toolName === 'simulate_cashflow_plan') {
    const horizonMonths = Math.min(12, Math.max(1, Math.round(Number(args.horizonMonths) || 3)));
    const includeSavings = Boolean(args.includeSavings);
    const rawEvents = Array.isArray(args.events) ? args.events.slice(0, 20) : [];
    const allowedKinds = new Set([
      'one_time_expense',
      'one_time_income',
      'monthly_expense',
      'monthly_income',
    ]);

    const events: {
      label: string;
      amountMinor: number;
      kind: 'one_time_expense' | 'one_time_income' | 'monthly_expense' | 'monthly_income';
      monthOffset: number;
    }[] = [];

    for (const rawEv of rawEvents) {
      if (!rawEv || typeof rawEv !== 'object') continue;
      const e = rawEv as Record<string, unknown>;
      const kind = typeof e.kind === 'string' && allowedKinds.has(e.kind) ? e.kind : null;
      if (!kind) continue;

      const evCurrency =
        typeof e.currency === 'string' && /^[A-Z]{3}$/i.test(e.currency.trim())
          ? e.currency.trim().toUpperCase()
          : baseline.baseCurrency;
      const parsedAmount = Number(e.amountMinor);
      if (!Number.isFinite(parsedAmount) || parsedAmount < 0 || parsedAmount > 1e13) continue;
      const rawAmountMinor = Math.round(parsedAmount);
      let baseAmountMinor = rawAmountMinor;

      if (evCurrency !== baseline.baseCurrency) {
        const converted = convertMinor(rawAmountMinor, evCurrency, baseline.baseCurrency, rateMap);
        if (converted === null) {
          return {
            error: `Missing exchange rate for ${evCurrency} -> ${baseline.baseCurrency}. Do NOT treat ${evCurrency} as ${baseline.baseCurrency}; ask the user for the exchange rate or tell them to add it in Settings -> Currencies.`,
            missingExchangeRate: true,
            fromCurrency: evCurrency,
            toCurrency: baseline.baseCurrency,
          };
        }
        baseAmountMinor = converted;
      }

      const rawOffset = Number(e.monthOffset);
      const monthOffset = Number.isFinite(rawOffset)
        ? Math.min(horizonMonths - 1, Math.max(0, Math.round(rawOffset)))
        : 0;

      events.push({
        label: sanitizeUntrustedLabel(typeof e.label === 'string' ? e.label : 'Item', 48) || 'Item',
        amountMinor: baseAmountMinor,
        kind: kind as 'one_time_expense' | 'one_time_income' | 'monthly_expense' | 'monthly_income',
        monthOffset,
      });
    }

    const startingBalance =
      baseline.balances.spendableCashMinor +
      (includeSavings ? baseline.balances.protectedSavingsMinor : 0);

    // Use recurring income if logged; avoid permanently baking one-off income spikes into future months
    const expectedMonthlyIncome =
      baseline.recurring.monthlyIncomeMinor > 0
        ? Math.min(
            Math.max(baseline.monthlyAverages.avgIncomeMinor, baseline.recurring.monthlyIncomeMinor),
            Math.round(baseline.recurring.monthlyIncomeMinor * 1.15),
          )
        : baseline.monthlyAverages.avgIncomeMinor;

    const projectedMonthlyVar = Math.round(baseline.thisMonth.projectedDailyVariableMinor * 30);
    const expectedMonthlyExpense =
      baseline.recurring.monthlyExpenseMinor > 0
        ? Math.max(
            baseline.recurring.monthlyExpenseMinor + projectedMonthlyVar,
            Math.round(baseline.monthlyAverages.avgExpenseMinor * 0.9),
          )
        : Math.max(baseline.monthlyAverages.avgExpenseMinor, projectedMonthlyVar);

    const baselineMonthlyNet = expectedMonthlyIncome - expectedMonthlyExpense;

    const now = parseIsoDate(baseline.asOfDate);
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth();
    const currentDay = now.getUTCDate();
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

    // Month 0: exact day-by-day simulation (variable daily pace only — never double-counts fixed Rent!)
    let month0ExtraNet = 0;
    let totalPlanExpenseMinor = 0;
    let totalPlanIncomeMinor = 0;

    for (const ev of events) {
      if (ev.kind === 'one_time_expense' && ev.monthOffset === 0) {
        month0ExtraNet -= ev.amountMinor;
        totalPlanExpenseMinor += ev.amountMinor;
      } else if (ev.kind === 'one_time_income' && ev.monthOffset === 0) {
        month0ExtraNet += ev.amountMinor;
        totalPlanIncomeMinor += ev.amountMinor;
      } else if (ev.kind === 'monthly_expense' && ev.monthOffset === 0) {
        month0ExtraNet -= ev.amountMinor;
        totalPlanExpenseMinor += ev.amountMinor;
      } else if (ev.kind === 'monthly_income' && ev.monthOffset === 0) {
        month0ExtraNet += ev.amountMinor;
        totalPlanIncomeMinor += ev.amountMinor;
      }
    }

    const effectiveScheduled: readonly ScheduledCashflowEvent[] =
      scheduledEvents.length > 0
        ? scheduledEvents
        : baseline.recurring.upcomingBills.map((b, i) => ({
            ruleId: `bill_${i}`,
            title: b.title,
            type: 'expense' as const,
            amountMinor: b.amountMinor,
            dateKey: b.dueDate,
          }));

    const month0DaySim = simulateMonth0DayByDay({
      asOfDate: baseline.asOfDate,
      year,
      month,
      currentDay,
      daysInMonth,
      startingCashMinor: startingBalance,
      extraNetTodayMinor: month0ExtraNet,
      projectedDailyVariableMinor: baseline.thisMonth.projectedDailyVariableMinor,
      scheduledEvents: effectiveScheduled,
    });

    const month0CashDelta = month0DaySim.endingCashMinor - startingBalance;
    let runningBalance = month0DaySim.endingCashMinor;
    let lowestBalanceMinor = Math.min(startingBalance, month0DaySim.lowestBalanceMinor);

    const month0Label = new Date(Date.UTC(year, month, 15)).toLocaleString('en-US', {
      month: 'short',
      timeZone: 'UTC',
    });

    const horizon: {
      monthLabel: string;
      projectedEndBalanceMinor: number;
      projectedNetSavingsMinor: number;
      shortfall: boolean;
    }[] = [
      {
        monthLabel: month0Label,
        projectedEndBalanceMinor: month0DaySim.endingCashMinor,
        projectedNetSavingsMinor: baseline.signals.projectedMonthNetMinor + month0ExtraNet,
        shortfall: month0DaySim.lowestBalanceMinor < 0 || month0DaySim.endingCashMinor < 0,
      },
    ];

    const lumpyIncluded: { title: string; date: string; monthOffset: number; amountMinor: number; formattedAmount: string }[] = [];

    for (let m = 1; m < horizonMonths; m += 1) {
      const d = new Date(Date.UTC(year, month + m, 15));
      const monthLabel = d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });

      let monthNet = baselineMonthlyNet;
      for (const lumpy of lumpyFutureEvents) {
        if (lumpy.monthOffset === m) {
          const extraAboveSmoothed = Math.max(0, lumpy.amountMinor - lumpy.smoothedMonthlyMinor);
          monthNet -= extraAboveSmoothed;
          lumpyIncluded.push({
            title: lumpy.title,
            date: lumpy.dateKey,
            monthOffset: m,
            amountMinor: lumpy.amountMinor,
            formattedAmount: formatMinor(lumpy.amountMinor, baseline.baseCurrency),
          });
        }
      }
      for (const ev of events) {
        if (ev.kind === 'one_time_expense' && ev.monthOffset === m) {
          monthNet -= ev.amountMinor;
          totalPlanExpenseMinor += ev.amountMinor;
        } else if (ev.kind === 'one_time_income' && ev.monthOffset === m) {
          monthNet += ev.amountMinor;
          totalPlanIncomeMinor += ev.amountMinor;
        } else if (ev.kind === 'monthly_expense' && m >= ev.monthOffset) {
          monthNet -= ev.amountMinor;
          totalPlanExpenseMinor += ev.amountMinor;
        } else if (ev.kind === 'monthly_income' && m >= ev.monthOffset) {
          monthNet += ev.amountMinor;
          totalPlanIncomeMinor += ev.amountMinor;
        }
      }

      runningBalance += monthNet;
      if (runningBalance < lowestBalanceMinor) {
        lowestBalanceMinor = runningBalance;
      }

      horizon.push({
        monthLabel,
        projectedEndBalanceMinor: runningBalance,
        projectedNetSavingsMinor: monthNet,
        shortfall: runningBalance < 0,
      });
    }

    return {
      currency: baseline.baseCurrency,
      includeSavings,
      startingBalanceMinor: startingBalance,
      formattedStartingBalance: formatMinor(startingBalance, baseline.baseCurrency),
      expectedMonthlyIncomeMinor: expectedMonthlyIncome,
      expectedMonthlyExpenseMinor: expectedMonthlyExpense,
      baselineMonthlyNetMinor: baselineMonthlyNet,
      month0CashDeltaMinor: month0CashDelta,
      firstNegativeDate: month0DaySim.firstNegativeDate,
      triggerBill: month0DaySim.triggerBill
        ? {
            title: month0DaySim.triggerBill.title,
            amountMinor: month0DaySim.triggerBill.amountMinor,
            formattedAmount: formatMinor(month0DaySim.triggerBill.amountMinor, baseline.baseCurrency),
            dueDate: month0DaySim.triggerBill.dateKey,
          }
        : null,
      lowestIntraMonthBalanceMinor: month0DaySim.lowestBalanceMinor,
      formattedLowestIntraMonthBalance: formatMinor(month0DaySim.lowestBalanceMinor, baseline.baseCurrency),
      lowestIntraMonthDate: month0DaySim.lowestBalanceDate,
      totalPlanExpenseMinor,
      totalPlanIncomeMinor,
      netPlanCostMinor: totalPlanExpenseMinor - totalPlanIncomeMinor,
      formattedNetPlanCost: formatMinor(totalPlanExpenseMinor - totalPlanIncomeMinor, baseline.baseCurrency),
      lowestBalanceMinor,
      formattedLowestBalance: formatMinor(lowestBalanceMinor, baseline.baseCurrency),
      endingBalanceMinor: runningBalance,
      formattedEndingBalance: formatMinor(runningBalance, baseline.baseCurrency),
      hasShortfall: lowestBalanceMinor < 0,
      ...(lumpyIncluded.length > 0 ? { lumpyBillsIncluded: lumpyIncluded } : {}),
      horizon,
    };
  }

  return { error: `Unknown tool: ${toolName}` };
}
