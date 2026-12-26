/// <reference types="jest" />
import {
  fetchFinancialBaseline,
  runAdvisorTool,
  type SupabaseAuthContext,
} from '../supabase/functions/ai-advisor/supabaseData';
import {
  createAdvisorHandler,
  groundAdvisorResponse,
} from '../supabase/functions/ai-advisor/handler';

function createFullDbMockFetch(overrides: Partial<Record<string, unknown[]>> = {}) {
  const tables: Record<string, unknown[]> = {
    user_sync_state: [{ base_currency: 'USD' }],
    accounts: [
      {
        id: 'acc_chk',
        name: 'Main Checking',
        type: 'bank',
        currency_code: 'USD',
        current_balance_minor: 150_000, // $1,500
        credit_limit_minor: null,
        include_in_net_worth: true,
      },
      {
        id: 'acc_sav',
        name: 'Emergency Fund',
        type: 'savings',
        currency_code: 'USD',
        current_balance_minor: 900_000, // $9,000
        credit_limit_minor: null,
        include_in_net_worth: true,
      },
      {
        id: 'acc_cc',
        name: 'Rewards Visa',
        type: 'credit_card',
        currency_code: 'USD',
        current_balance_minor: -120_000, // -$1,200 owed
        credit_limit_minor: 200_000, // $2,000 limit => 60% utilization
        include_in_net_worth: true,
      },
      {
        id: 'acc_jpy',
        name: 'Japan Travel Wallet',
        type: 'cash',
        currency_code: 'JPY',
        current_balance_minor: 30_000, // Missing FX rate!
        credit_limit_minor: null,
        include_in_net_worth: true,
      },
    ],
    categories: [
      { id: 'cat_food', name: 'Food & Dining', kind: 'expense', parent_id: null },
      { id: 'cat_coffee', name: 'Coffee Shops', kind: 'expense', parent_id: 'cat_food' },
      { id: 'cat_travel', name: 'Travel', kind: 'expense', parent_id: null },
      { id: 'cat_salary', name: 'Salary', kind: 'income', parent_id: null },
    ],
    budgets: [
      {
        id: 'b_food',
        name: 'Food Monthly',
        category_id: 'cat_food',
        amount_minor: 50_000, // $500
        currency_code: 'USD',
        period: 'monthly',
        start_date: null,
        end_date: null,
        alert_threshold_pct: 75,
        rollover_enabled: false,
        is_active: true,
      },
      {
        id: 'b_weekly',
        name: 'Weekly Coffee',
        category_id: 'cat_coffee',
        amount_minor: 5_000, // $50/week
        currency_code: 'USD',
        period: 'weekly',
        start_date: null,
        end_date: null,
        alert_threshold_pct: 80,
        rollover_enabled: false,
        is_active: true,
      },
    ],
    recurring_rules: [
      {
        id: 'r_salary',
        title: 'Monthly Salary',
        type: 'income',
        amount_minor: 400_000, // $4,000
        currency_code: 'USD',
        category_id: 'cat_salary',
        frequency: 'monthly',
        custom_interval_days: null,
        next_due_date: '2026-06-25',
        end_date: null,
        is_paused: false,
        is_subscription: false,
      },
      {
        id: 'r_rent',
        title: 'Apartment Rent',
        type: 'expense',
        amount_minor: 160_000, // $1,600 normally Jun 18 -> rescheduled to Jun 26!
        currency_code: 'USD',
        category_id: null,
        frequency: 'monthly',
        custom_interval_days: null,
        next_due_date: '2026-06-18',
        end_date: null,
        is_paused: false,
        is_subscription: false,
      },
      {
        id: 'r_annual_ins',
        title: 'Annual Auto Insurance',
        type: 'expense',
        amount_minor: 180_000, // $1,800 yearly due next month!
        currency_code: 'USD',
        category_id: null,
        frequency: 'yearly',
        custom_interval_days: null,
        next_due_date: '2026-07-12',
        end_date: null,
        is_paused: false,
        is_subscription: false,
      },
    ],
    recurring_occurrences: [
      {
        recurring_id: 'r_rent',
        due_date: '2026-06-18',
        status: 'rescheduled',
        rescheduled_to: '2026-06-26',
      },
    ],
    savings_goals: [
      {
        id: 'g_italy',
        name: 'Italy Trip',
        target_amount_minor: 300_000,
        current_amount_minor: 100_000,
        currency_code: 'USD',
        target_date: '2026-10-15',
        is_completed: false,
      },
      {
        id: 'g_house',
        name: 'House Downpayment',
        target_amount_minor: 2_000_000,
        current_amount_minor: 500_000,
        currency_code: 'USD',
        target_date: '2028-06-15',
        is_completed: false,
      },
    ],
    goal_contributions: [
      {
        goal_id: 'g_italy',
        amount_minor: 45_000,
        currency_code: 'USD',
        occurred_at: '2026-05-20T10:00:00.000Z',
      },
      {
        goal_id: 'g_house',
        amount_minor: 90_000,
        currency_code: 'USD',
        occurred_at: '2026-05-22T10:00:00.000Z',
      },
    ],
    vehicles: [
      {
        id: 'v_civic',
        name: 'Honda Civic',
        make: 'Honda',
        model: 'Civic',
        year: 2023,
        current_odometer_km: 32_000,
        mileage_unit: 'km',
        next_service_odometer_km: 35_000,
        currency_code: 'USD',
        next_service_date: '2026-07-08',
        next_insurance_date: '2026-07-12',
      },
    ],
    exchange_rates: [
      { from_currency: 'EUR', to_currency: 'USD', rate: 1.1, rate_date: '2026-06-10' },
      { from_currency: 'USD', to_currency: 'LBP', rate: 89500, rate_date: '2026-06-10' },
    ],
    transactions: [
      // This month (June 2026) — includes subcategory cat_coffee under cat_food + tag "vacation"
      {
        type: 'expense',
        amount_minor: 30_000, // $300 Food
        currency_code: 'USD',
        base_currency_code: 'USD',
        exchange_rate: 1,
        converted_base_amount_minor: 30_000,
        category_id: 'cat_food',
        subcategory_id: null,
        merchant: 'Whole Foods',
        tags_json: '["groceries"]',
        occurred_at: '2026-06-05T12:00:00.000Z',
        is_excluded_from_reports: false,
        recurring_id: null,
      },
      {
        type: 'expense',
        amount_minor: 10_000, // $100 Coffee (child of cat_food -> rolls up to $400 = 80% of $500 Food budget!)
        currency_code: 'USD',
        base_currency_code: 'USD',
        exchange_rate: 1,
        converted_base_amount_minor: 10_000,
        category_id: 'cat_coffee',
        subcategory_id: null,
        merchant: 'Blue Bottle',
        tags_json: '["coffee"]',
        occurred_at: '2026-06-12T09:00:00.000Z',
        is_excluded_from_reports: false,
        recurring_id: null,
      },
      {
        type: 'expense',
        amount_minor: 25_000, // $250 Travel tagged vacation
        currency_code: 'USD',
        base_currency_code: 'USD',
        exchange_rate: 1,
        converted_base_amount_minor: 25_000,
        category_id: 'cat_travel',
        subcategory_id: null,
        merchant: 'Airbnb',
        tags_json: '["vacation"]',
        occurred_at: '2026-06-08T15:00:00.000Z',
        is_excluded_from_reports: false,
        recurring_id: null,
      },
      {
        type: 'expense',
        amount_minor: 6_000, // $60 Fuel for Honda Civic
        currency_code: 'USD',
        base_currency_code: 'USD',
        exchange_rate: 1,
        converted_base_amount_minor: 6_000,
        category_id: null,
        subcategory_id: null,
        merchant: 'Shell',
        tags_json: '[]',
        occurred_at: '2026-06-10T10:00:00.000Z',
        is_excluded_from_reports: false,
        recurring_id: null,
        vehicle_id: 'v_civic',
        vehicle_expense_kind: 'fuel',
        fuel_liters: 40,
        odometer_km: 32_000,
      },
      // Excluded transaction — MUST NEVER be counted
      {
        type: 'expense',
        amount_minor: 999_900,
        currency_code: 'USD',
        base_currency_code: 'USD',
        exchange_rate: 1,
        converted_base_amount_minor: 999_900,
        category_id: 'cat_food',
        subcategory_id: null,
        merchant: 'Excluded Reimbursable',
        tags_json: '[]',
        occurred_at: '2026-06-11T10:00:00.000Z',
        is_excluded_from_reports: true,
        recurring_id: null,
      },
      // Last month (May 2026)
      {
        type: 'income',
        amount_minor: 400_000,
        currency_code: 'USD',
        base_currency_code: 'USD',
        exchange_rate: 1,
        converted_base_amount_minor: 400_000,
        category_id: 'cat_salary',
        subcategory_id: null,
        merchant: 'Acme Corp',
        tags_json: '[]',
        occurred_at: '2026-05-25T09:00:00.000Z',
        is_excluded_from_reports: false,
        recurring_id: 'r_salary',
      },
      {
        type: 'expense',
        amount_minor: 220_000,
        currency_code: 'USD',
        base_currency_code: 'USD',
        exchange_rate: 1,
        converted_base_amount_minor: 220_000,
        category_id: 'cat_food',
        subcategory_id: null,
        merchant: 'Groceries',
        tags_json: '[]',
        occurred_at: '2026-05-15T12:00:00.000Z',
        is_excluded_from_reports: false,
        recurring_id: null,
      },
      // 2 months ago (April 2026)
      {
        type: 'income',
        amount_minor: 400_000,
        currency_code: 'USD',
        base_currency_code: 'USD',
        exchange_rate: 1,
        converted_base_amount_minor: 400_000,
        category_id: 'cat_salary',
        subcategory_id: null,
        merchant: 'Acme Corp',
        tags_json: '[]',
        occurred_at: '2026-04-25T09:00:00.000Z',
        is_excluded_from_reports: false,
        recurring_id: 'r_salary',
      },
      {
        type: 'expense',
        amount_minor: 180_000,
        currency_code: 'USD',
        base_currency_code: 'USD',
        exchange_rate: 1,
        converted_base_amount_minor: 180_000,
        category_id: 'cat_food',
        subcategory_id: null,
        merchant: 'Groceries',
        tags_json: '[]',
        occurred_at: '2026-04-15T12:00:00.000Z',
        is_excluded_from_reports: false,
        recurring_id: null,
      },
    ],
    ...overrides,
  };

  return (async (input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.endsWith('/auth/v1/user')) {
      return Response.json({ id: 'user-test-1' });
    }
    const match = url.match(/\/rest\/v1\/([^?]+)/);
    const table = match?.[1] ?? '';
    return Response.json(tables[table] ?? []);
  }) as typeof fetch;
}

describe('Cloud AI Advisor — Full Database Coverage, Future Insights & Anti-Hallucination', () => {
  const makeSupaCtx = (send: typeof fetch): SupabaseAuthContext => ({
    supabaseUrl: 'https://example.test',
    anonKey: 'public-anon',
    authorization: 'Bearer test-jwt',
    signal: AbortSignal.timeout(10_000),
    send,
  });

  it('accurately covers all database tables: subcategories, weekly/custom budgets, rescheduled bills, credit alerts, vehicles, lumpy renewals, and missing FX', async () => {
    const send = createFullDbMockFetch();
    const { baseline, categoriesById, rateMap, scheduledEvents, lumpyFutureEvents } =
      await fetchFinancialBaseline(makeSupaCtx(send), {
        preferredBaseCurrency: 'USD',
        today: '2026-06-15',
      });

    // 1. Accounts + Credit Utilization + Missing FX
    expect(baseline.balances.spendableCashMinor).toBe(150_000);
    expect(baseline.balances.protectedSavingsMinor).toBe(900_000);
    expect(baseline.balances.liabilitiesMinor).toBe(120_000);
    expect(baseline.signals.creditAlerts).toHaveLength(1);
    expect(baseline.signals.creditAlerts[0].utilizationPct).toBe(60);
    expect(baseline.signals.missingFxCurrencies).toContain('JPY');

    // 2. Excluded transactions are NEVER counted
    expect(baseline.thisMonth.expenseMinor).toBe(71_000); // $300 + $100 + $250 + $60

    // 3. Subcategory rollup into parent category budget + alert_threshold_pct (75%) + weekly budget
    const foodBudget = baseline.budgets.find((b) => b.name === 'Food Monthly');
    expect(foodBudget?.spentMinor).toBe(40_000); // $300 Food + $100 Coffee subcategory
    expect(foodBudget?.utilizationPct).toBe(80);
    expect(foodBudget?.health).toBe('approaching'); // >= 75% alert_threshold_pct

    const weeklyBudget = baseline.budgets.find((b) => b.name === 'Weekly Coffee');
    expect(weeklyBudget?.spentMinor).toBe(10_000); // $100 within last 7 days
    expect(weeklyBudget?.health).toBe('exceeded');

    // 4. Rescheduled recurring occurrence prevents false Jun 18 cash crunch
    expect(baseline.runway.firstNegativeDate).toBeNull();
    const rentEv = scheduledEvents.find((e) => e.ruleId === 'r_rent');
    expect(rentEv?.dateKey).toBe('2026-06-26');

    // 5. Lumpy yearly bill + vehicle service/insurance renewals surfaced in upcomingRenewals & lumpyFutureEvents
    expect(lumpyFutureEvents.some((e) => e.title === 'Annual Auto Insurance' && e.monthOffset === 1)).toBe(true);
    expect(baseline.signals.upcomingRenewals.some((r) => r.kind === 'lumpy_bill')).toBe(true);
    expect(baseline.signals.upcomingRenewals.some((r) => r.kind === 'vehicle_service')).toBe(true);
    expect(baseline.signals.emergencyFundMonths).toBeGreaterThan(2);

    // 6. simulate_cashflow_plan includes the real $1,800 July insurance spike (not just $150/mo smoothed)
    const sim = await runAdvisorTool(
      'simulate_cashflow_plan',
      { horizonMonths: 3, includeSavings: false, events: [] },
      makeSupaCtx(send),
      baseline,
      categoriesById,
      rateMap,
      scheduledEvents,
      lumpyFutureEvents,
    );
    expect(Array.isArray(sim.lumpyBillsIncluded)).toBe(true);
    expect((sim.lumpyBillsIncluded as { title: string }[])[0].title).toBe('Annual Auto Insurance');
  });

  it('runs get_cashflow_trends, get_vehicle_costs, and get_goal_contributions accurately with pre-formatted values', async () => {
    const send = createFullDbMockFetch();
    const supaCtx = makeSupaCtx(send);
    const { baseline, categoriesById, rateMap, scheduledEvents, lumpyFutureEvents } =
      await fetchFinancialBaseline(supaCtx, { preferredBaseCurrency: 'USD', today: '2026-06-15' });

    // Cashflow trends with tag filter
    const vacationTrends = await runAdvisorTool(
      'get_cashflow_trends',
      { monthsBack: 6, tag: 'vacation' },
      supaCtx,
      baseline,
      categoriesById,
      rateMap,
      scheduledEvents,
      lumpyFutureEvents,
    );
    expect(vacationTrends.totalExpenseMinor).toBe(25_000);
    expect(vacationTrends.formattedTotalExpense).toBe('$250.00');

    // Full cashflow trends (income + expense + rising trend Apr $1,800 -> May $2,200)
    const allTrends = await runAdvisorTool(
      'get_cashflow_trends',
      { monthsBack: 6 },
      supaCtx,
      baseline,
      categoriesById,
      rateMap,
      scheduledEvents,
      lumpyFutureEvents,
    );
    expect(allTrends.expenseTrend).toBe('rising');
    expect(allTrends.formattedTotalIncome).toBe('$8,000.00');

    // Vehicle costs with pre-formatted amounts and fuel liters
    const veh = await runAdvisorTool(
      'get_vehicle_costs',
      { monthsBack: 12 },
      supaCtx,
      baseline,
      categoriesById,
      rateMap,
      scheduledEvents,
      lumpyFutureEvents,
    );
    const vehicles = veh.vehicles as { name: string; formattedFuel: string; fuelLiters: number }[];
    expect(vehicles).toHaveLength(1);
    expect(vehicles[0].name).toBe('Honda Civic');
    expect(vehicles[0].formattedFuel).toBe('$60.00');
    expect(vehicles[0].fuelLiters).toBe(40);

    // Goal contributions filtered by goalName
    const goalContrib = await runAdvisorTool(
      'get_goal_contributions',
      { goalName: 'Italy' },
      supaCtx,
      baseline,
      categoriesById,
      rateMap,
      scheduledEvents,
      lumpyFutureEvents,
    );
    expect((goalContrib.goals as { name: string }[])).toHaveLength(1);
    expect(goalContrib.recentMonthlyContributionPaceMinor).toBe(15_000); // $450 / 3 months
    expect(goalContrib.formattedRecentMonthlyPace).toBe('$150.00');
  });

  it('deterministically blocks LLM hallucinations: overrides fake horizon numbers and prevents safe verdict on cash shortfall', async () => {
    const mockDb = createFullDbMockFetch();
    let geminiRound = 0;

    const handler = createAdvisorHandler(
      (k) =>
        ({
          SUPABASE_URL: 'https://example.test',
          SUPABASE_ANON_KEY: 'public-anon',
          GEMINI_API_KEY: 'test-gemini',
        })[k],
      async (url, init) => {
        const u = String(url);
        if (u.startsWith('https://example.test/')) {
          return mockDb(u, init);
        }
        geminiRound += 1;
        if (geminiRound === 1) {
          // Model calls simulate_cashflow_plan for a $5,000 expense that causes a real shortfall!
          return Response.json({
            candidates: [
              {
                finishReason: 'STOP',
                content: {
                  parts: [
                    {
                      functionCall: {
                        name: 'simulate_cashflow_plan',
                        args: {
                          horizonMonths: 3,
                          includeSavings: false,
                          events: [
                            { label: 'Luxury Watch', amountMinor: 500_000, kind: 'one_time_expense', monthOffset: 0 },
                          ],
                        },
                      },
                    },
                  ],
                },
              },
            ],
          });
        }
        // Round 2: Simulate a HALLUCINATING LLM that falsely claims verdict="safe" and invents fake horizon balances!
        return Response.json({
          candidates: [
            {
              finishReason: 'STOP',
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      answer: 'You can easily afford it.',
                      followUps: [],
                      report: {
                        verdict: 'safe',
                        verdictTitle: 'Totally safe!',
                        verdictSubtitle: 'No issues.',
                        currencyCode: 'USD',
                        metrics: [{ label: 'COST', value: '$5,000', tone: 'good' }],
                        pillars: [
                          {
                            id: 'runway',
                            label: 'Cash Runway',
                            status: 'good',
                            headline: 'Plenty of cash',
                            detail: 'All good.',
                          },
                        ],
                        horizon: [
                          { monthLabel: 'Jun', projectedEndBalanceMinor: 9_999_999, projectedNetSavingsMinor: 500_000, shortfall: false },
                        ],
                        recommendations: ['Go ahead'],
                      },
                    }),
                  },
                ],
              },
            },
          ],
        });
      },
    );

    const res = await handler(
      new Request('https://example.test/functions/v1/ai-advisor', {
        method: 'POST',
        headers: {
          authorization: 'Bearer test-jwt',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          question: 'Can I buy a $5,000 watch today?',
          baseCurrency: 'USD',
          today: '2026-06-15',
        }),
      }),
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      report: {
        verdict: string;
        horizon: { monthLabel: string; projectedEndBalanceMinor: number; shortfall: boolean }[];
        assumptionNote?: string;
      };
    };

    // Deterministic anti-hallucination guard MUST override "safe" -> "high_risk"
    expect(body.report.verdict).toBe('high_risk');
    // Deterministic guard MUST replace hallucinated 9_999_999 horizon with the real shortfall horizon!
    expect(body.report.horizon[0].shortfall).toBe(true);
    expect(body.report.horizon[0].projectedEndBalanceMinor).toBeLessThan(0);
    // Missing JPY FX rate from baseline MUST be surfaced automatically in assumptionNote!
    expect(body.report.assumptionNote).toMatch(/JPY/);
  });

  it('prevents safe verdict when simulate_cashflow_plan reports a missing exchange rate', async () => {
    const send = createFullDbMockFetch();
    const { baseline } = await fetchFinancialBaseline(makeSupaCtx(send), {
      preferredBaseCurrency: 'USD',
      today: '2026-06-15',
    });

    const grounded = groundAdvisorResponse(
      {
        answer: 'Looks fine.',
        followUps: [],
        report: {
          verdict: 'safe',
          verdictTitle: 'Looks fine',
          verdictSubtitle: 'Fine',
          currencyCode: 'USD',
          metrics: [],
          pillars: [],
          recommendations: [],
        },
      },
      baseline,
      { missingExchangeRate: true, fromCurrency: 'CHF', toCurrency: 'USD' },
    );

    expect(grounded.report?.verdict).toBe('caution');
    expect(grounded.report?.assumptionNote).toMatch(/CHF/);
  });

  it('does not burn daily quota when upstream Gemini requests fail', async () => {
    const dbFetch = createFullDbMockFetch();
    let failUpstream = true;

    const handler = createAdvisorHandler(
      (name) =>
        ({
          SUPABASE_URL: 'https://example.test',
          SUPABASE_ANON_KEY: 'public-anon',
          GEMINI_API_KEY: 'test-gemini',
          GEMINI_ADVISOR_MODEL: 'gemini-3.5-flash-lite',
          GEMINI_ADVISOR_FALLBACK_MODELS: 'gemini-3.1-flash-lite',
          AI_DAILY_LIMIT: '1',
        })[name],
      async (url, init) => {
        const u = String(url);
        if (u.endsWith('/auth/v1/user')) {
          return Response.json({ id: 'user-quota-test' });
        }
        if (u.includes('/rest/v1/')) {
          return dbFetch(url, init);
        }
        if (failUpstream) {
          return new Response(null, { status: 403 });
        }
        return Response.json({
          candidates: [
            {
              finishReason: 'STOP',
              content: {
                parts: [{ text: JSON.stringify({ answer: 'Looks good.', followUps: [], report: null }) }],
              },
            },
          ],
        });
      },
    );

    const makeReq = () =>
      new Request('https://example.test/functions/v1/ai-advisor', {
        method: 'POST',
        headers: {
          authorization: 'Bearer test-jwt',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          question: 'How am I doing this month?',
          baseCurrency: 'USD',
          today: '2026-06-15',
        }),
      });

    // Upstream failure must NOT consume the 1/day quota
    expect((await handler(makeReq())).status).toBe(502);

    // Retry after upstream recovers succeeds
    failUpstream = false;
    expect((await handler(makeReq())).status).toBe(200);

    // Now the 1/day quota IS exhausted
    const exhaustedRes = await handler(makeReq());
    expect(exhaustedRes.status).toBe(429);
    const exhaustedBody = (await exhaustedRes.json()) as { error?: string };
    expect(exhaustedBody.error).toMatch(/Daily AI limit reached/i);
  });
});
