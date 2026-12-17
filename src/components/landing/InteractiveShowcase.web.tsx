import React, { useEffect, useRef, useState } from 'react';
import { Check, Mic, RotateCcw } from './Icons.web';
import { PochetteAccountCard } from './PochetteAssets.web';

/* ==========================================================================
   POCHETTE VOICE — CINEMATIC DARK VOICE-TO-LEDGER STAGE (#voice)
   ========================================================================== */

interface VoiceScenario {
  id: string;
  label: string;
  transcript: string;
  type: 'expense' | 'income';
  amountDisplay: string;
  merchant: string;
  category: string;
  accountName: string;
  currency: string;
  beforeBalance: string;
  afterBalance: string;
  cardColor: 'obsidian' | 'silver';
  cardPattern: 'guilloche' | 'geometric';
  cardIcon: 'bank' | 'cash';
}

const VOICE_SCENARIOS: readonly VoiceScenario[] = [
  {
    id: 'fuel',
    label: 'Spent $25 on fuel',
    transcript: '“Spent $25 on fuel.”',
    type: 'expense',
    amountDisplay: '-$25.00',
    merchant: 'Fuel',
    category: 'Transport',
    accountName: 'Everyday',
    currency: 'USD',
    beforeBalance: '$4,145.50',
    afterBalance: '$4,120.50',
    cardColor: 'obsidian',
    cardPattern: 'guilloche',
    cardIcon: 'bank',
  },
  {
    id: 'salary',
    label: 'Received $2,800 salary',
    transcript: '“Received $2,800 salary.”',
    type: 'income',
    amountDisplay: '+$2,800.00',
    merchant: 'Monthly Payroll',
    category: 'Salary',
    accountName: 'Everyday',
    currency: 'USD',
    beforeBalance: '$1,345.50',
    afterBalance: '$4,145.50',
    cardColor: 'obsidian',
    cardPattern: 'guilloche',
    cardIcon: 'bank',
  },
  {
    id: 'coffee',
    label: 'Coffee 420,000 LBP',
    transcript: '“Paid 420,000 LBP at the bakery.”',
    type: 'expense',
    amountDisplay: '-420,000 LBP',
    merchant: 'Bakery & Coffee',
    category: 'Dining',
    accountName: 'Cash',
    currency: 'LBP',
    beforeBalance: '3,580,000 LBP',
    afterBalance: '3,160,000 LBP',
    cardColor: 'silver',
    cardPattern: 'geometric',
    cardIcon: 'cash',
  },
];

const WAVE_HEIGHTS = [24, 52, 86, 44, 96, 62, 34, 78, 92, 48, 68, 30, 82, 56, 40, 26];

export function VoiceSection() {
  const [scenarioIdx, setScenarioIdx] = useState<number>(0);
  const [phase, setPhase] = useState<'ready' | 'listening' | 'parsed' | 'confirmed'>('parsed');
  const timerRef = useRef<number | null>(null);

  const scenario = VOICE_SCENARIOS[scenarioIdx] ?? VOICE_SCENARIOS[0];

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const runScenario = (idx: number) => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    setScenarioIdx(idx);
    setPhase('listening');
    timerRef.current = window.setTimeout(() => {
      setPhase('parsed');
    }, 950);
  };

  const handleConfirm = () => {
    setPhase('confirmed');
  };

  const liveBalance = phase === 'confirmed' ? scenario.afterBalance : scenario.beforeBalance;

  return (
    <section id="voice" className="fx-voice-band" aria-labelledby="pl-voice-heading">
      <div className="fx-voice-glow" aria-hidden="true" />
      <div className="pl-container">
        <div className="fx-voice-grid">
          {/* Left: Editorial Copy + Scenario Triggers */}
          <div className="fx-voice-copy">
            <span className="fx-kicker fx-kicker--light">02 · Pochette Voice</span>
            <h2 id="pl-voice-heading" className="fx-h2 fx-h2--light">
              Just say it.
              <br />
              Logged in seconds.
            </h2>
            <p className="fx-voice-lead">
              Speak naturally in English, Arabic, or French. Pochette extracts the amount, currency,
              merchant, and account — then waits for your single-tap confirmation.
            </p>

            <div className="fx-voice-prompts" role="group" aria-label="Try a voice prompt">
              {VOICE_SCENARIOS.map((item, idx) => {
                const active = idx === scenarioIdx;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    className={`fx-voice-prompt ${active ? 'fx-voice-prompt--active' : ''}`}
                    onClick={() => runScenario(idx)}
                  >
                    <Mic size={15} />
                    <span>“{item.label}”</span>
                  </button>
                );
              })}
            </div>

            <div className="fx-voice-footnote">
              Interactive simulation · No microphone permission required
            </div>
          </div>

          {/* Right: Voice-to-Ledger Live Theater */}
          <div className="fx-voice-stage">
            <div className="fx-voice-console">
              <div className="fx-voice-console-top">
                <span className="fx-voice-status">
                  <span
                    className={`fx-voice-dot ${phase === 'listening' ? 'fx-voice-dot--pulse' : ''}`}
                    aria-hidden="true"
                  />
                  {phase === 'listening'
                    ? 'Listening…'
                    : phase === 'confirmed'
                      ? 'Balance updated'
                      : 'Ready to confirm'}
                </span>

                <button
                  type="button"
                  className="fx-voice-replay"
                  onClick={() => runScenario(scenarioIdx)}
                >
                  <RotateCcw size={13} />
                  <span>Replay</span>
                </button>
              </div>

              {/* Acoustic Equalizer */}
              <div
                className={`fx-voice-wave ${phase === 'listening' ? 'fx-voice-wave--active' : ''}`}
                aria-hidden="true"
              >
                {WAVE_HEIGHTS.map((h, i) => (
                  <span
                    key={i}
                    className="fx-voice-bar"
                    style={{
                      height: `${phase === 'listening' ? h : Math.max(16, Math.round(h * 0.32))}%`,
                      animationDelay: `${i * 55}ms`,
                    }}
                  />
                ))}
              </div>

              <div className="fx-voice-transcript">{scenario.transcript}</div>

              {/* Parsed Ledger Fields */}
              <div className="fx-voice-parsed">
                <div className="fx-parsed-cell">
                  <span className="fx-parsed-label">Amount</span>
                  <span
                    className={`fx-parsed-val pl-tabular ${
                      scenario.type === 'income' ? 'fx-val-pos' : 'fx-val-neg'
                    }`}
                  >
                    {scenario.amountDisplay}
                  </span>
                </div>
                <div className="fx-parsed-cell">
                  <span className="fx-parsed-label">Merchant</span>
                  <span className="fx-parsed-val">{scenario.merchant}</span>
                </div>
                <div className="fx-parsed-cell">
                  <span className="fx-parsed-label">Category</span>
                  <span className="fx-parsed-val">{scenario.category}</span>
                </div>
                <div className="fx-parsed-cell">
                  <span className="fx-parsed-label">Account</span>
                  <span className="fx-parsed-val">{scenario.accountName}</span>
                </div>
              </div>

              <div className="fx-voice-actions">
                <button
                  type="button"
                  className={`fx-voice-confirm ${phase === 'confirmed' ? 'fx-voice-confirm--done' : ''}`}
                  onClick={handleConfirm}
                  disabled={phase === 'listening'}
                >
                  {phase === 'confirmed' ? (
                    <>
                      <Check size={15} />
                      <span>Recorded to {scenario.accountName}</span>
                    </>
                  ) : (
                    <span>Confirm transaction</span>
                  )}
                </button>
              </div>
            </div>

            {/* Live Account Card Balance Reaction */}
            <div className="fx-voice-card-preview">
              <div className="fx-voice-card-meta">
                <span>Live account preview</span>
                <span className="pl-tabular" data-testid="voice-live-balance">
                  {liveBalance}
                </span>
              </div>
              <div className="fx-voice-card-shell">
                <PochetteAccountCard
                  name={scenario.accountName}
                  balance={liveBalance}
                  typeLabel={scenario.cardIcon === 'cash' ? 'Cash' : 'Debit'}
                  currency={scenario.currency}
                  color={scenario.cardColor}
                  pattern={scenario.cardPattern}
                  icon={scenario.cardIcon}
                  showChip={scenario.cardIcon === 'bank'}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ==========================================================================
   FINANCIAL CLARITY — SWISS-GRID ANALYTICS, LEDGER & BUDGETS (#insights)
   ========================================================================== */

interface MonthBar {
  month: string;
  income: number;
  expense: number;
}

const CASHFLOW_MONTHS: readonly MonthBar[] = [
  { month: 'Jul', income: 2650, expense: 1580 },
  { month: 'Aug', income: 2720, expense: 1490 },
  { month: 'Sep', income: 2800, expense: 1620 },
  { month: 'Oct', income: 2940, expense: 1510 },
  { month: 'Nov', income: 2760, expense: 1390 },
  { month: 'Dec', income: 2800, expense: 1428 },
];

const SPENDING_CATEGORIES = [
  { name: 'Housing & Utilities', pct: 38, amount: '$542', color: 'var(--pl-donut-series-1)' },
  { name: 'Groceries', pct: 24, amount: '$343', color: 'var(--pl-donut-series-2)' },
  { name: 'Dining & Coffee', pct: 18, amount: '$257', color: 'var(--pl-donut-series-3)' },
  { name: 'Transport & Fuel', pct: 12, amount: '$171', color: 'var(--pl-donut-series-4)' },
  { name: 'Travel & Other', pct: 8, amount: '$115', color: 'var(--pl-donut-series-5)' },
] as const;

interface LedgerRow {
  id: string;
  merchant: string;
  category: string;
  account: string;
  date: string;
  amount: string;
  kind: 'expense' | 'income';
}

const LEDGER_ROWS: readonly LedgerRow[] = [
  {
    id: 'tx-1',
    merchant: 'Fuel',
    category: 'Transport · Voice',
    account: 'Everyday',
    date: 'Today',
    amount: '-$25.00',
    kind: 'expense',
  },
  {
    id: 'tx-2',
    merchant: 'Bakery & Coffee',
    category: 'Dining',
    account: 'Cash · LBP',
    date: 'Today',
    amount: '-420,000 LBP',
    kind: 'expense',
  },
  {
    id: 'tx-3',
    merchant: 'Dinner',
    category: 'Dining',
    account: 'Everyday',
    date: 'Yesterday',
    amount: '-$83.00',
    kind: 'expense',
  },
  {
    id: 'tx-4',
    merchant: 'Weekly Market',
    category: 'Groceries',
    account: 'Everyday',
    date: '3 days ago',
    amount: '-$110.00',
    kind: 'expense',
  },
  {
    id: 'tx-5',
    merchant: 'Monthly Payroll',
    category: 'Salary',
    account: 'Everyday',
    date: 'Dec 1',
    amount: '+$2,800.00',
    kind: 'income',
  },
];

export function InsightsSection() {
  const [selectedMonth, setSelectedMonth] = useState<number>(5);
  const [filter, setFilter] = useState<'all' | 'expense' | 'income'>('all');
  const [goalSaved, setGoalSaved] = useState<number>(2100);

  const activeMonth = CASHFLOW_MONTHS[selectedMonth] ?? CASHFLOW_MONTHS[5];
  const netMonth = activeMonth.income - activeMonth.expense;
  const maxVal = 3100;

  const visibleRows =
    filter === 'all' ? LEDGER_ROWS : LEDGER_ROWS.filter((row) => row.kind === filter);

  const goalTarget = 3000;
  const goalPct = Math.min(100, Math.round((goalSaved / goalTarget) * 100));

  return (
    <section id="insights" className="fx-section" aria-labelledby="pl-insights-heading">
      <div className="pl-container">
        <div className="fx-section-header fx-section-header--split">
          <div>
            <span className="fx-kicker">03 · Clarity, Ledger & Goals</span>
            <h2 id="pl-insights-heading" className="fx-h2">
              Understand every dollar.
              <br />
              Plan what comes next.
            </h2>
          </div>
          <p className="fx-section-lead">
            Live cash flow, category breakdowns, multi-currency transactions, and savings
            milestones — presented with calm precision.
          </p>
        </div>

        {/* Architectural 2-Column Swiss Grid */}
        <div className="fx-clarity-board">
          {/* Left Panel: Cash Flow & Category Breakdown */}
          <div className="fx-clarity-col">
            <div className="fx-clarity-kpis">
              <div className="fx-kpi">
                <span className="fx-kpi-label">{activeMonth.month} Income</span>
                <span className="fx-kpi-val fx-val-pos pl-tabular">
                  +${activeMonth.income.toLocaleString()}
                </span>
              </div>
              <div className="fx-kpi">
                <span className="fx-kpi-label">{activeMonth.month} Spending</span>
                <span className="fx-kpi-val pl-tabular">
                  -${activeMonth.expense.toLocaleString()}
                </span>
              </div>
              <div className="fx-kpi">
                <span className="fx-kpi-label">Net Saved</span>
                <span className="fx-kpi-val pl-tabular">+${netMonth.toLocaleString()}</span>
              </div>
            </div>

            {/* 6-Month Bar Chart */}
            <div className="fx-chart-block">
              <div className="fx-chart-head">
                <span className="fx-block-title">6-Month Cash Flow</span>
                <span className="fx-chart-legend">
                  <span>
                    <i className="fx-legend-dot fx-legend-dot--in" />
                    Income
                  </span>
                  <span>
                    <i className="fx-legend-dot fx-legend-dot--out" />
                    Spending
                  </span>
                </span>
              </div>

              <div className="fx-bars" role="group" aria-label="Monthly income versus spending">
                {CASHFLOW_MONTHS.map((item, idx) => {
                  const active = idx === selectedMonth;
                  return (
                    <button
                      key={item.month}
                      type="button"
                      className={`fx-bar-group ${active ? 'fx-bar-group--active' : ''}`}
                      aria-pressed={active}
                      onClick={() => setSelectedMonth(idx)}
                    >
                      <div className="fx-bar-pair">
                        <span
                          data-anim="bar-col"
                          className="fx-bar fx-bar--in"
                          style={{ height: `${Math.round((item.income / maxVal) * 100)}%` }}
                        />
                        <span
                          data-anim="bar-col"
                          className="fx-bar fx-bar--out"
                          style={{ height: `${Math.round((item.expense / maxVal) * 100)}%` }}
                        />
                      </div>
                      <span className="fx-bar-label">{item.month}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Category Breakdown */}
            <div className="fx-category-block">
              <div className="fx-chart-head">
                <span className="fx-block-title">Spending Breakdown</span>
                <span className="fx-block-sub pl-tabular">$1,428 total</span>
              </div>

              <div className="fx-stacked-bar" aria-hidden="true">
                {SPENDING_CATEGORIES.map((cat) => (
                  <span
                    key={cat.name}
                    style={{ width: `${cat.pct}%`, background: cat.color }}
                  />
                ))}
              </div>

              <div className="fx-cat-list">
                {SPENDING_CATEGORIES.map((cat) => (
                  <div key={cat.name} className="fx-cat-row">
                    <span className="fx-cat-name">
                      <i className="fx-cat-dot" style={{ background: cat.color }} />
                      {cat.name}
                    </span>
                    <span className="fx-cat-vals pl-tabular">
                      <strong>{cat.amount}</strong>
                      <span>{cat.pct}%</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right Panel: Living Ledger + Budgets & Goals */}
          <div className="fx-clarity-col">
            <div className="fx-ledger-head">
              <span className="fx-block-title">Recent Activity</span>
              <div className="fx-filter-tabs" role="tablist" aria-label="Filter transactions">
                {(['all', 'expense', 'income'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={filter === tab}
                    className={`fx-filter-tab ${filter === tab ? 'fx-filter-tab--active' : ''}`}
                    onClick={() => setFilter(tab)}
                  >
                    {tab === 'all' ? 'All' : tab === 'expense' ? 'Expenses' : 'Income'}
                  </button>
                ))}
              </div>
            </div>

            <div className="fx-ledger-list">
              {visibleRows.map((row) => (
                <div key={row.id} className="fx-ledger-row">
                  <div className="fx-ledger-main">
                    <span className="fx-ledger-merchant">{row.merchant}</span>
                    <span className="fx-ledger-meta">
                      {row.category} · {row.account} · {row.date}
                    </span>
                  </div>
                  <span
                    className={`fx-ledger-amt pl-tabular ${
                      row.kind === 'income' ? 'fx-val-pos' : ''
                    }`}
                  >
                    {row.amount}
                  </span>
                </div>
              ))}
            </div>

            {/* Budgets & Savings Goals */}
            <div className="fx-plans-strip">
              <div className="fx-plan-meter">
                <div className="fx-plan-meter-top">
                  <div>
                    <span className="fx-block-title">Monthly Essentials</span>
                    <span className="fx-block-sub">Budget · $772 remaining</span>
                  </div>
                  <span className="fx-plan-pct pl-tabular">65%</span>
                </div>
                <div className="fx-progress-track">
                  <div className="fx-progress-fill" style={{ width: '65%' }} />
                </div>
              </div>

              <div className="fx-plan-meter">
                <div className="fx-plan-meter-top">
                  <div>
                    <span className="fx-block-title">Summer in Italy</span>
                    <span className="fx-block-sub pl-tabular">
                      Savings Goal · €{goalSaved.toLocaleString()} of €{goalTarget.toLocaleString()}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="fx-goal-boost"
                    onClick={() =>
                      setGoalSaved((prev) => (prev >= goalTarget ? 2100 : prev + 150))
                    }
                  >
                    {goalSaved >= goalTarget ? 'Reset' : '+€150'}
                  </button>
                </div>
                <div className="fx-progress-track">
                  <div className="fx-progress-fill" style={{ width: `${goalPct}%` }} />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
