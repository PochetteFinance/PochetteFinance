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
  vehicle_id?: string | null;
  vehicle_expense_kind?: string | null;
}

interface VehicleRow {
  id: string;
  name: string;
  make: string;
  model: string;
  year: number | null;
  current_odometer_km: number;
  currency_code: string;
  next_service_date: string | null;
  next_insurance_date: string | null;
}

interface GoalContributionRow {
  goal_id: string;
  amount_minor: number;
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
      missingExchangeRate?: boolean;
    }[];
  };
  thisMonth: {
    incomeMinor: number;
    formattedIncome: string;
    expenseMinor: number;
    formattedExpense: string;
    netSavingsMinor: number;
    formattedNetSavings: string;
    savingsRatePct: number | null;
    averageDailyExpenseMinor: number;
    formattedAvgDailyExpense: string;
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
    avgIncomeMinor: number;
    avgExpenseMinor: number;
    avgNetSavingsMinor: number;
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
    utilizationPct: number | null;
    health: 'healthy' | 'approaching' | 'exceeded' | 'missing_rate';
  }[];
  savingsGoals: {
    name: string;
    currency: string;
    currentMinor: number;
    formattedCurrent: string;
    targetMinor: number;
    formattedTarget: string;
    progressPct: number;
    targetDate: string | null;
  }[];
  exchangeRates: Record<string, number>;
}

const ZERO_DECIMAL = new Set(['LBP', 'JPY', 'KRW', 'VND']);
const THREE_DECIMAL = new Set(['JOD', 'KWD', 'BHD', 'OMR', 'TND']);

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

export async function fetchFinancialBaseline(
  ctx: SupabaseAuthContext,
  options: { preferredBaseCurrency?: string; today?: string },
): Promise<{
  baseline: AdvisorFinancialBaseline;
  categoriesById: Map<string, CategoryRow>;
  rateMap: Map<string, number>;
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

  const ninetyDaysAgo = new Date(now.getTime() - 92 * 86_400_000).toISOString();

  const [
    syncStateRows,
    accounts,
    categories,
    budgets,
    recurringRules,
    savingsGoals,
    exchangeRates,
    recentTxs,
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
      'budgets?select=id,name,category_id,amount_minor,currency_code,period,rollover_enabled,is_active&deleted_at=is.null&is_active=eq.true&limit=100',
    ),
    queryRest<RecurringRuleRow>(
      ctx,
      'recurring_rules?select=id,title,type,amount_minor,currency_code,category_id,frequency,custom_interval_days,next_due_date,end_date,is_paused,is_subscription&deleted_at=is.null&is_paused=eq.false&limit=150',
    ),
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
      `transactions?select=type,amount_minor,currency_code,base_currency_code,exchange_rate,converted_base_amount_minor,category_id,subcategory_id,merchant,occurred_at,is_excluded_from_reports&deleted_at=is.null&occurred_at=gte.${encodeURIComponent(ninetyDaysAgo)}&order=occurred_at.desc&limit=600`,
    ),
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

  const accountSummaries = accounts.map((a) => {
    const baseBal = convertMinor(a.current_balance_minor, a.currency_code, baseCurrency, rateMap);
    const val = baseBal ?? 0;
    if (a.type === 'savings') {
      protectedSavingsMinor += Math.max(0, val);
    } else if (liabilityTypes.has(a.type)) {
      liabilitiesMinor += Math.abs(val);
    } else if (spendableTypes.has(a.type)) {
      spendableCashMinor += val;
    } else {
      otherAssetsMinor += val;
    }
    return {
      name: a.name,
      type: a.type,
      currency: a.currency_code,
      balanceMinor: a.current_balance_minor,
      formattedBalance: formatMinor(a.current_balance_minor, a.currency_code),
      baseBalanceMinor: baseBal,
      formattedBaseBalance: baseBal !== null ? formatMinor(baseBal, baseCurrency) : null,
      ...(baseBal === null ? { missingExchangeRate: true } : {}),
    };
  });

  const netWorthMinor =
    spendableCashMinor + protectedSavingsMinor + otherAssetsMinor - liabilitiesMinor;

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
  const thisMonthCatTotals = new Map<string, number>();
  const prevMonthCatTotals = new Map<string, number>();
  const thisMonthMerchants = new Map<string, { amountMinor: number; count: number }>();
  const monthlyBuckets = new Map<string, { income: number; expense: number }>();

  for (const tx of recentTxs) {
    if (tx.is_excluded_from_reports) continue;
    if (tx.type !== 'expense' && tx.type !== 'income') continue;
    const amt = txBaseAmount(tx, baseCurrency, rateMap);
    const ym = tx.occurred_at.slice(0, 7);
    const bucket = monthlyBuckets.get(ym) ?? { income: 0, expense: 0 };
    if (tx.type === 'income') bucket.income += amt;
    else bucket.expense += amt;
    monthlyBuckets.set(ym, bucket);

    if (tx.occurred_at >= monthStartIso) {
      if (tx.type === 'income') {
        thisMonthIncome += amt;
      } else {
        thisMonthExpense += amt;
        const catName =
          (tx.category_id && categoriesById.get(tx.category_id)?.name) || 'Uncategorized';
        thisMonthCatTotals.set(catName, (thisMonthCatTotals.get(catName) ?? 0) + amt);
        const merchant = (tx.merchant || '').trim();
        if (merchant && merchant.toLowerCase() !== 'merchant') {
          const mEntry = thisMonthMerchants.get(merchant) ?? { amountMinor: 0, count: 0 };
          mEntry.amountMinor += amt;
          mEntry.count += 1;
          thisMonthMerchants.set(merchant, mEntry);
        }
      }
    } else if (ym === prevMonthPrefix && tx.type === 'expense') {
      const catName =
        (tx.category_id && categoriesById.get(tx.category_id)?.name) || 'Uncategorized';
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

  const monthValues = [...monthlyBuckets.values()];
  const monthsSampled = Math.max(1, monthValues.length);
  const avgIncomeMinor = Math.round(
    monthValues.reduce((s, m) => s + m.income, 0) / monthsSampled,
  );
  const avgExpenseMinor = Math.round(
    monthValues.reduce((s, m) => s + m.expense, 0) / monthsSampled,
  );

  // Recurring & upcoming bills this month
  let monthlyRecurringExpenseMinor = 0;
  let monthlyRecurringIncomeMinor = 0;
  let upcomingBillsThisMonthMinor = 0;
  let upcomingIncomeThisMonthMinor = 0;
  const upcomingBills: { title: string; amountMinor: number; formattedAmount: string; dueDate: string }[] = [];
  const subscriptionList: { title: string; monthlyMinor: number; formattedMonthly: string; frequency: string }[] = [];

  for (const rule of recurringRules) {
    if (rule.type === 'transfer') continue;
    const baseAmt =
      convertMinor(rule.amount_minor, rule.currency_code, baseCurrency, rateMap) ?? 0;
    const monthlyAmt = normalizeToMonthly(baseAmt, rule.frequency, rule.custom_interval_days);
    if (rule.type === 'expense') {
      monthlyRecurringExpenseMinor += monthlyAmt;
      if (rule.is_subscription) {
        subscriptionList.push({
          title: rule.title,
          monthlyMinor: monthlyAmt,
          formattedMonthly: formatMinor(monthlyAmt, baseCurrency),
          frequency: rule.frequency,
        });
      }
      if (rule.next_due_date >= asOfDate && rule.next_due_date <= monthEndKey) {
        upcomingBillsThisMonthMinor += baseAmt;
        upcomingBills.push({
          title: rule.title,
          amountMinor: baseAmt,
          formattedAmount: formatMinor(baseAmt, baseCurrency),
          dueDate: rule.next_due_date,
        });
      }
    } else if (rule.type === 'income') {
      monthlyRecurringIncomeMinor += monthlyAmt;
      if (rule.next_due_date >= asOfDate && rule.next_due_date <= monthEndKey) {
        upcomingIncomeThisMonthMinor += baseAmt;
      }
    }
  }

  // Budget status (this month) — never mix currencies when FX rate is missing
  const budgetSummaries = budgets.map((b) => {
    const catName = b.category_id ? (categoriesById.get(b.category_id)?.name ?? null) : null;
    const spentBase = b.category_id
      ? (thisMonthCatTotals.get(catName ?? '') ?? 0)
      : thisMonthExpense;
    const spentInBudgetCur = convertMinor(spentBase, baseCurrency, b.currency_code, rateMap);
    if (spentInBudgetCur === null) {
      return {
        name: b.name,
        category: catName,
        currency: b.currency_code,
        spentMinor: null,
        formattedSpent: null,
        limitMinor: b.amount_minor,
        formattedLimit: formatMinor(b.amount_minor, b.currency_code),
        utilizationPct: null,
        health: 'missing_rate' as const,
      };
    }
    const pct =
      b.amount_minor > 0 ? Number(((spentInBudgetCur / b.amount_minor) * 100).toFixed(1)) : 0;
    const health: 'healthy' | 'approaching' | 'exceeded' =
      pct >= 100 ? 'exceeded' : pct >= 80 ? 'approaching' : 'healthy';
    return {
      name: b.name,
      category: catName,
      currency: b.currency_code,
      spentMinor: spentInBudgetCur,
      formattedSpent: formatMinor(spentInBudgetCur, b.currency_code),
      limitMinor: b.amount_minor,
      formattedLimit: formatMinor(b.amount_minor, b.currency_code),
      utilizationPct: pct,
      health,
    };
  });

  const goalSummaries = savingsGoals
    .filter((g) => !g.is_completed)
    .map((g) => ({
      name: g.name,
      currency: g.currency_code,
      currentMinor: g.current_amount_minor,
      formattedCurrent: formatMinor(g.current_amount_minor, g.currency_code),
      targetMinor: g.target_amount_minor,
      formattedTarget: formatMinor(g.target_amount_minor, g.currency_code),
      progressPct:
        g.target_amount_minor > 0
          ? Number(((g.current_amount_minor / g.target_amount_minor) * 100).toFixed(1))
          : 0,
      targetDate: g.target_date,
    }));

  const exchangeRateSummary: Record<string, number> = {};
  for (const [k, v] of rateMap.entries()) {
    exchangeRateSummary[k] = v;
  }

  const netSavingsThisMonth = thisMonthIncome - thisMonthExpense;
  const avgDailyExpenseMinor = Math.round(thisMonthExpense / Math.max(1, currentDay));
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
      netSavingsMinor: netSavingsThisMonth,
      formattedNetSavings: formatMinor(netSavingsThisMonth, baseCurrency),
      savingsRatePct:
        thisMonthIncome > 0
          ? Number(((netSavingsThisMonth / thisMonthIncome) * 100).toFixed(1))
          : null,
      averageDailyExpenseMinor: avgDailyExpenseMinor,
      formattedAvgDailyExpense: formatMinor(avgDailyExpenseMinor, baseCurrency),
      topCategories,
      topMerchants,
    },
    lastMonth: lastMonthSummary,
    monthlyAverages: {
      monthsSampled,
      avgIncomeMinor,
      avgExpenseMinor,
      avgNetSavingsMinor: avgIncomeMinor - avgExpenseMinor,
    },
    recurring: {
      monthlyExpenseMinor: monthlyRecurringExpenseMinor,
      monthlyIncomeMinor: monthlyRecurringIncomeMinor,
      upcomingBillsThisMonthMinor,
      upcomingIncomeThisMonthMinor,
      upcomingBills: upcomingBills.slice(0, 12),
      topSubscriptions: subscriptionList
        .sort((a, b) => b.monthlyMinor - a.monthlyMinor)
        .slice(0, 8),
    },
    budgets: budgetSummaries,
    savingsGoals: goalSummaries,
    exchangeRates: exchangeRateSummary,
  };

  return { baseline, categoriesById, rateMap };
}

export async function runAdvisorTool(
  toolName: string,
  args: Record<string, unknown>,
  ctx: SupabaseAuthContext,
  baseline: AdvisorFinancialBaseline,
  categoriesById: Map<string, CategoryRow>,
  rateMap: Map<string, number>,
): Promise<Record<string, unknown>> {
  if (toolName === 'query_spending_history') {
    const monthsBack = Math.min(12, Math.max(1, Number(args.monthsBack) || 6));
    const categoryFilter =
      typeof args.categoryName === 'string' ? args.categoryName.trim().toLowerCase() : '';
    const merchantFilter =
      typeof args.merchantQuery === 'string' ? args.merchantQuery.trim().toLowerCase() : '';

    const since = new Date(
      parseIsoDate(baseline.asOfDate).getTime() - monthsBack * 31 * 86_400_000,
    ).toISOString();

    const rows = await queryRest<TransactionRow>(
      ctx,
      `transactions?select=type,amount_minor,currency_code,base_currency_code,exchange_rate,converted_base_amount_minor,category_id,subcategory_id,merchant,occurred_at,is_excluded_from_reports&deleted_at=is.null&type=eq.expense&occurred_at=gte.${encodeURIComponent(since)}&order=occurred_at.desc&limit=500`,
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
      byMerchant.set(tx.merchant, (byMerchant.get(tx.merchant) ?? 0) + amt);
    }

    return {
      currency: baseline.baseCurrency,
      monthsBack,
      matchingCount: count,
      totalMinor,
      monthlyAverageMinor: Math.round(totalMinor / monthsBack),
      byMonth: [...byMonth.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([month, amountMinor]) => ({ month, amountMinor })),
      topMerchants: [...byMerchant.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([merchant, amountMinor]) => ({ merchant, amountMinor })),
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
        'vehicles?select=id,name,make,model,year,current_odometer_km,currency_code,next_service_date,next_insurance_date&deleted_at=is.null&is_archived=eq.false&limit=20',
      ),
      queryRest<TransactionRow>(
        ctx,
        `transactions?select=type,amount_minor,currency_code,base_currency_code,exchange_rate,converted_base_amount_minor,category_id,subcategory_id,merchant,occurred_at,is_excluded_from_reports,vehicle_id,vehicle_expense_kind&deleted_at=is.null&vehicle_id=not.is.null&occurred_at=gte.${encodeURIComponent(since)}&limit=300`,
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
        for (const tx of txs) {
          if (tx.vehicle_id !== v.id || tx.is_excluded_from_reports) continue;
          const amt = txBaseAmount(tx, baseline.baseCurrency, rateMap);
          if (tx.vehicle_expense_kind === 'fuel') fuelMinor += amt;
          else if (tx.vehicle_expense_kind === 'maintenance') maintenanceMinor += amt;
          else if (tx.vehicle_expense_kind === 'insurance') insuranceMinor += amt;
          else otherMinor += amt;
        }
        return {
          name: v.name,
          make: v.make,
          model: v.model,
          year: v.year,
          nextServiceDate: v.next_service_date,
          nextInsuranceDate: v.next_insurance_date,
          totalMinor: fuelMinor + maintenanceMinor + insuranceMinor + otherMinor,
          fuelMinor,
          maintenanceMinor,
          insuranceMinor,
          otherMinor,
        };
      }),
    };
  }

  if (toolName === 'get_goal_contributions') {
    const [goals, contribs] = await Promise.all([
      queryRest<SavingsGoalRow>(
        ctx,
        'savings_goals?select=id,name,target_amount_minor,current_amount_minor,currency_code,target_date,is_completed&deleted_at=is.null&is_archived=eq.false&limit=50',
      ),
      queryRest<GoalContributionRow>(
        ctx,
        'goal_contributions?select=goal_id,amount_minor,occurred_at&deleted_at=is.null&order=occurred_at.desc&limit=100',
      ),
    ]);

    const goalNameMap = new Map(goals.map((g) => [g.id, g.name]));
    return {
      goals: goals.map((g) => ({
        name: g.name,
        currency: g.currency_code,
        currentMinor: g.current_amount_minor,
        targetMinor: g.target_amount_minor,
        targetDate: g.target_date,
        isCompleted: g.is_completed,
      })),
      recentContributions: contribs.slice(0, 20).map((c) => ({
        goalName: goalNameMap.get(c.goal_id) ?? 'Goal',
        amountMinor: c.amount_minor,
        occurredAt: c.occurred_at.slice(0, 10),
      })),
    };
  }

  if (toolName === 'simulate_cashflow_plan') {
    const horizonMonths = Math.min(12, Math.max(1, Number(args.horizonMonths) || 3));
    const includeSavings = Boolean(args.includeSavings);
    const rawEvents = Array.isArray(args.events) ? args.events : [];

    const events: {
      label: string;
      amountMinor: number;
      kind: string;
      monthOffset: number;
    }[] = [];

    for (const rawEv of rawEvents) {
      if (!rawEv || typeof rawEv !== 'object') continue;
      const e = rawEv as Record<string, unknown>;
      const evCurrency =
        typeof e.currency === 'string' && /^[A-Z]{3}$/i.test(e.currency.trim())
          ? e.currency.trim().toUpperCase()
          : baseline.baseCurrency;
      const rawAmountMinor = Math.max(0, Math.round(Number(e.amountMinor) || 0));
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

      events.push({
        label: typeof e.label === 'string' ? e.label.slice(0, 60) : 'Item',
        amountMinor: baseAmountMinor,
        kind: typeof e.kind === 'string' ? e.kind : 'one_time_expense',
        monthOffset: Math.min(horizonMonths - 1, Math.max(0, Math.round(Number(e.monthOffset) || 0))),
      });
    }

    const startingBalance =
      baseline.balances.spendableCashMinor +
      (includeSavings ? baseline.balances.protectedSavingsMinor : 0);

    const expectedMonthlyIncome = Math.max(
      baseline.monthlyAverages.avgIncomeMinor,
      baseline.recurring.monthlyIncomeMinor,
    );
    const expectedMonthlyExpense = Math.max(
      baseline.monthlyAverages.avgExpenseMinor,
      baseline.recurring.monthlyExpenseMinor,
    );
    const baselineMonthlyNet = expectedMonthlyIncome - expectedMonthlyExpense;

    const now = parseIsoDate(baseline.asOfDate);
    let runningBalance = startingBalance;
    let lowestBalanceMinor = startingBalance;
    let totalPlanExpenseMinor = 0;
    let totalPlanIncomeMinor = 0;

    const horizon: {
      monthLabel: string;
      projectedEndBalanceMinor: number;
      projectedNetSavingsMinor: number;
      shortfall: boolean;
    }[] = [];

    for (let m = 0; m < horizonMonths; m += 1) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + m, 15));
      const monthLabel = d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });

      // Month 0 only has remaining days + upcoming bills/income; future months use full baseline net
      let monthNet =
        m === 0
          ? baseline.recurring.upcomingIncomeThisMonthMinor -
            baseline.recurring.upcomingBillsThisMonthMinor -
            Math.round(
              baseline.thisMonth.averageDailyExpenseMinor * baseline.daysLeftInMonth * 0.75,
            )
          : baselineMonthlyNet;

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
      baselineMonthlyNetMinor: baselineMonthlyNet,
      totalPlanExpenseMinor,
      totalPlanIncomeMinor,
      netPlanCostMinor: totalPlanExpenseMinor - totalPlanIncomeMinor,
      formattedNetPlanCost: formatMinor(totalPlanExpenseMinor - totalPlanIncomeMinor, baseline.baseCurrency),
      lowestBalanceMinor,
      formattedLowestBalance: formatMinor(lowestBalanceMinor, baseline.baseCurrency),
      endingBalanceMinor: runningBalance,
      formattedEndingBalance: formatMinor(runningBalance, baseline.baseCurrency),
      hasShortfall: lowestBalanceMinor < 0,
      horizon,
    };
  }

  return { error: `Unknown tool: ${toolName}` };
}
