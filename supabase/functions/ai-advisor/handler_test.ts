import { createAdvisorHandler, parseAdvisorModelResponse } from './handler.ts';

const config: Record<string, string> = {
  SUPABASE_URL: 'https://example.test',
  SUPABASE_ANON_KEY: 'public-anon',
  GEMINI_API_KEY: 'private-gemini',
};

function request(body: unknown, token = 'Bearer session-jwt') {
  return new Request('https://example.test/functions/v1/ai-advisor', {
    method: 'POST',
    headers: { authorization: token, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function assert(value: unknown, msg = 'Assertion failed'): asserts value {
  if (!value) throw new Error(msg);
}

function mockSupabaseResponse(url: string): Response | null {
  if (url.endsWith('/auth/v1/user')) {
    return Response.json({ id: 'user-123' });
  }
  if (!url.includes('/rest/v1/')) return null;

  if (url.includes('/rest/v1/user_sync_state')) {
    return Response.json([{ base_currency: 'USD' }]);
  }
  if (url.includes('/rest/v1/accounts')) {
    return Response.json([
      {
        id: 'acc_1',
        name: 'Checking',
        type: 'bank',
        currency_code: 'USD',
        current_balance_minor: 350000,
        credit_limit_minor: null,
        include_in_net_worth: true,
      },
      {
        id: 'acc_2',
        name: 'Emergency Savings',
        type: 'savings',
        currency_code: 'USD',
        current_balance_minor: 500000,
        credit_limit_minor: null,
        include_in_net_worth: true,
      },
    ]);
  }
  if (url.includes('/rest/v1/categories')) {
    return Response.json([
      { id: 'cat_travel', name: 'Travel', kind: 'expense', parent_id: null },
      { id: 'cat_food', name: 'Food & Dining', kind: 'expense', parent_id: null },
    ]);
  }
  if (url.includes('/rest/v1/budgets')) {
    return Response.json([
      {
        id: 'b_1',
        name: 'Food Budget',
        category_id: 'cat_food',
        amount_minor: 50000,
        currency_code: 'USD',
        period: 'monthly',
        rollover_enabled: false,
        is_active: true,
      },
    ]);
  }
  if (url.includes('/rest/v1/recurring_rules')) {
    return Response.json([
      {
        id: 'r_1',
        title: 'Rent',
        type: 'expense',
        amount_minor: 100000,
        currency_code: 'USD',
        category_id: null,
        frequency: 'monthly',
        custom_interval_days: null,
        next_due_date: '2026-06-28',
        end_date: null,
        is_paused: false,
        is_subscription: false,
      },
    ]);
  }
  if (url.includes('/rest/v1/savings_goals')) {
    return Response.json([
      {
        id: 'g_1',
        name: 'Italy Trip',
        target_amount_minor: 200000,
        current_amount_minor: 60000,
        currency_code: 'USD',
        target_date: '2026-09-01',
        is_completed: false,
      },
    ]);
  }
  if (url.includes('/rest/v1/exchange_rates')) {
    return Response.json([
      { from_currency: 'EUR', to_currency: 'USD', rate: 1.08, rate_date: '2026-06-15' },
    ]);
  }
  if (url.includes('/rest/v1/transactions')) {
    return Response.json([
      {
        type: 'income',
        amount_minor: 400000,
        currency_code: 'USD',
        base_currency_code: 'USD',
        exchange_rate: 1,
        converted_base_amount_minor: 400000,
        category_id: null,
        subcategory_id: null,
        merchant: 'Employer',
        occurred_at: '2026-06-01T09:00:00.000Z',
        is_excluded_from_reports: false,
      },
      {
        type: 'expense',
        amount_minor: 30000,
        currency_code: 'USD',
        base_currency_code: 'USD',
        exchange_rate: 1,
        converted_base_amount_minor: 30000,
        category_id: 'cat_food',
        subcategory_id: null,
        merchant: 'Trattoria',
        occurred_at: '2026-06-10T18:00:00.000Z',
        is_excluded_from_reports: false,
      },
    ]);
  }
  return Response.json([]);
}

Deno.test('requires valid bearer session', async () => {
  const handler = createAdvisorHandler(
    (name) => config[name],
    async () => Response.json({ error: 'unauthorized' }, { status: 401 }),
  );
  assert((await handler(request({ question: 'Italy trip?' }, ''))).status === 401);
  assert((await handler(request({ question: 'Italy trip?' }))).status === 401);
});

Deno.test('blocks write commands via policy guard without calling Supabase or Gemini', async () => {
  const calls: string[] = [];
  const handler = createAdvisorHandler((name) => config[name], async (url) => {
    const u = String(url);
    calls.push(u);
    if (u.endsWith('/auth/v1/user')) return Response.json({ id: 'user-123' });
    return Response.json({});
  });
  const res = await handler(request({ question: 'Delete my transactions' }));
  assert(res.status === 200);
  const body = await res.json();
  assert(body.provider === 'policy_guard');
  assert(calls.length === 1 && calls[0].endsWith('/auth/v1/user'));
});

Deno.test('queries Supabase with user JWT, runs simulate_cashflow_plan tool, and returns hybrid report', async () => {
  const supabaseUrls: string[] = [];
  const geminiBodies: unknown[] = [];
  let geminiRound = 0;

  const handler = createAdvisorHandler((name) => config[name], async (url, init) => {
    const u = String(url);
    const mocked = mockSupabaseResponse(u);
    if (mocked) {
      if (u.includes('/rest/v1/')) {
        supabaseUrls.push(u);
        const h = new Headers(init?.headers);
        assert(h.get('authorization') === 'Bearer session-jwt', 'must forward user JWT for RLS');
        assert(!u.includes('notes'), 'must never select private notes column');
      }
      return mocked;
    }

    geminiRound += 1;
    geminiBodies.push(JSON.parse(String(init?.body ?? '{}')));

    if (geminiRound === 1) {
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
                        { label: 'Italy trip', amountMinor: 150000, kind: 'one_time_expense', monthOffset: 1 },
                        { label: 'Sell laptop', amountMinor: 70000, kind: 'one_time_income', monthOffset: 0 },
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

    return Response.json({
      candidates: [
        {
          finishReason: 'STOP',
          content: {
            parts: [
              {
                text: JSON.stringify({
                  answer: 'Your Italy plan looks very doable once you sell the laptop for $700.',
                  followUps: [
                    { label: 'Add $400 shopping', prompt: 'What if I also spend $400 shopping in Italy?' },
                  ],
                  report: {
                    verdict: 'safe',
                    verdictTitle: 'Italy trip fits your cashflow',
                    verdictSubtitle: 'Net cost is $800 after selling your laptop, keeping your checking buffer healthy.',
                    currencyCode: 'USD',
                    metrics: [
                      { label: 'NET COST', value: '$800', tone: 'good' },
                      { label: 'LOWEST CASH', value: '$2,150', tone: 'good' },
                    ],
                    pillars: [
                      {
                        id: 'runway',
                        label: 'Cash Runway',
                        status: 'good',
                        headline: 'No cash shortfall projected',
                        detail: 'Checking stays well above zero across all 3 months.',
                      },
                    ],
                    recommendations: ['Set aside the $700 laptop proceeds in checking before booking flights.'],
                    followUps: [
                      { label: 'What if laptop sells for $500?', prompt: 'What if I only get $500 for the laptop?' },
                    ],
                  },
                }),
              },
            ],
          },
        },
      ],
    });
  });

  const res = await handler(
    request({
      question: 'I want to go to Italy next month for $1500 and sell my laptop for $700',
      baseCurrency: 'USD',
      today: '2026-06-18',
      history: [{ role: 'user', content: 'Thinking about a summer trip' }],
    }),
  );

  assert(res.status === 200, `Expected 200, got ${res.status}`);
  const data = await res.json();
  assert(data.provider === 'gemini');
  assert(data.toolsUsed.includes('simulate_cashflow_plan'));
  assert(data.answer.includes('Italy plan'));
  assert(data.report?.verdict === 'safe');
  assert(data.report?.metrics?.length === 2);
  assert(supabaseUrls.length >= 6);
  assert(geminiBodies.length === 2);
});

Deno.test('parseAdvisorModelResponse handles fenced JSON and plain text fallback cleanly', () => {
  const fenced = parseAdvisorModelResponse(
    '```json\n{"answer":"How much do flights cost?","followUps":[{"label":"Around $1,000","prompt":"Flights and hotel will be around $1,000"}],"report":null}\n```',
    'USD',
  );
  assert(fenced.answer === 'How much do flights cost?');
  assert(fenced.report === null);
  assert(fenced.followUps.length === 1);

  const plain = parseAdvisorModelResponse('Plain helpful text without JSON.', 'USD');
  assert(plain.answer === 'Plain helpful text without JSON.');
  assert(plain.report === null);
});

Deno.test('converts 22,000,000 LBP in simulate_cashflow_plan instead of treating as $22M USD', async () => {
  let toolResponsePayload: Record<string, unknown> | null = null;
  let geminiRound = 0;

  const handler = createAdvisorHandler((name) => config[name], async (url, init) => {
    const u = String(url);
    if (u.includes('/rest/v1/exchange_rates')) {
      return Response.json([
        { from_currency: 'USD', to_currency: 'LBP', rate: 89500, rate_date: '2026-06-15' },
      ]);
    }
    const mocked = mockSupabaseResponse(u);
    if (mocked) return mocked;

    geminiRound += 1;
    const reqBody = JSON.parse(String(init?.body ?? '{}')) as {
      contents?: { parts?: { functionResponse?: { response?: Record<string, unknown> } }[] }[];
    };

    if (geminiRound === 1) {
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
                      horizonMonths: 2,
                      includeSavings: false,
                      events: [
                        {
                          label: 'Phone',
                          amountMinor: 22000000,
                          currency: 'LBP',
                          kind: 'one_time_expense',
                          monthOffset: 0,
                        },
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

    const lastTurn = reqBody.contents?.[reqBody.contents.length - 1];
    toolResponsePayload = lastTurn?.parts?.[0]?.functionResponse?.response ?? null;

    return Response.json({
      candidates: [
        {
          finishReason: 'STOP',
          content: {
            parts: [
              {
                text: JSON.stringify({
                  answer: '22,000,000 LBP is about $245.81 USD and fits comfortably.',
                  followUps: [],
                  report: null,
                }),
              },
            ],
          },
        },
      ],
    });
  });

  const res = await handler(
    request({
      question: 'Can I buy a phone for 22 million Lebanese pounds?',
      baseCurrency: 'USD',
      today: '2026-06-18',
    }),
  );
  assert(res.status === 200);
  assert(toolResponsePayload !== null, 'expected tool response payload');
  const netCost = Number((toolResponsePayload as Record<string, unknown>).netPlanCostMinor);
  assert(netCost === 24581, `Expected 24581 USD minor ($245.81), got ${netCost}`);
});
