import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Check,
  CreditCard,
  Eye,
  EyeOff,
  Home,
  Mic,
  Plus,
  X,
} from 'lucide-react';
import { PochetteLockup, PochetteMark } from './PochetteAppComponents';
import {
  APP_WALLET_CARD_PALETTES,
  AppWalletCardPatternLayer,
  type AppCardColor,
  type AppCardPattern,
} from './AppWalletCardPatterns';

type DemoTheme = 'dark' | 'light';
type DemoAccent = 'jade' | 'slate' | 'bronze' | 'graphite';
type DemoTab = 'home' | 'activity' | 'insights' | 'accounts';

const ACCENTS: Record<DemoAccent, { light: string; dark: string; softLight: string; softDark: string }> = {
  jade: {
    light: '#087654',
    dark: '#34C796',
    softLight: 'rgba(8, 118, 84, 0.12)',
    softDark: 'rgba(52, 199, 150, 0.16)',
  },
  slate: {
    light: '#2E6BC6',
    dark: '#5E9EFF',
    softLight: 'rgba(46, 107, 198, 0.12)',
    softDark: 'rgba(94, 158, 255, 0.16)',
  },
  bronze: {
    light: '#9E6E33',
    dark: '#D4A15E',
    softLight: 'rgba(158, 110, 51, 0.12)',
    softDark: 'rgba(212, 161, 94, 0.16)',
  },
  graphite: {
    light: '#18181B',
    dark: '#E4E4E7',
    softLight: 'rgba(24, 24, 27, 0.09)',
    softDark: 'rgba(228, 228, 231, 0.14)',
  },
};

interface DemoTx {
  id: string;
  merchant: string;
  category: string;
  wallet: string;
  date: string;
  amount: string;
  type: 'expense' | 'income';
}

const INITIAL_TXS: readonly DemoTx[] = [
  { id: '1', merchant: 'Fuel Station', category: 'Transport', wallet: 'Everyday', date: 'Today', amount: '-$25.00', type: 'expense' },
  { id: '2', merchant: 'Artisan Bakery', category: 'Dining', wallet: 'Cash', date: 'Today', amount: '-420,000 LBP', type: 'expense' },
  { id: '3', merchant: 'Monthly Payroll', category: 'Salary', wallet: 'Everyday', date: 'Dec 15', amount: '+$2,800.00', type: 'income' },
  { id: '4', merchant: 'Fresh Market', category: 'Groceries', wallet: 'Everyday', date: 'Dec 14', amount: '-$84.20', type: 'expense' },
  { id: '5', merchant: 'City Apartment', category: 'Housing', wallet: 'Everyday', date: 'Dec 10', amount: '-$980.00', type: 'expense' },
  { id: '6', merchant: 'Airline Deposit', category: 'Travel', wallet: 'Travel', date: 'Dec 8', amount: '-€240.00', type: 'expense' },
];

const DEMO_WALLETS: readonly {
  id: string;
  name: string;
  type: string;
  currency: string;
  balance: string;
  color: AppCardColor;
  pattern: AppCardPattern;
}[] = [
  { id: 'everyday', name: 'Everyday', type: 'Debit', currency: 'USD', balance: '$4,145.50', color: 'obsidian', pattern: 'guilloche' },
  { id: 'cash', name: 'Cash Pocket', type: 'Cash', currency: 'LBP', balance: '3,580,000 LBP', color: 'silver', pattern: 'monolith' },
  { id: 'travel', name: 'Travel Reserve', type: 'Savings', currency: 'EUR', balance: '€2,100.00', color: 'jade', pattern: 'mesh' },
  { id: 'credit', name: 'Platinum Card', type: 'Credit', currency: 'USD', balance: '$640.00', color: 'navy', pattern: 'lattice' },
];

function readParams(): { theme: DemoTheme; accent: DemoAccent } {
  const params = new URLSearchParams(window.location.search);
  const t = params.get('theme');
  const a = params.get('accent');
  return {
    theme: t === 'light' ? 'light' : 'dark',
    accent: a === 'slate' || a === 'bronze' || a === 'graphite' ? a : 'jade',
  };
}

export const PochetteDemoApp: React.FC = () => {
  const initial = readParams();
  const [theme, setTheme] = useState<DemoTheme>(initial.theme);
  const [accentId, setAccentId] = useState<DemoAccent>(initial.accent);
  const [tab, setTab] = useState<DemoTab>('home');
  const [balanceMode, setBalanceMode] = useState<'net_worth' | 'spending'>('net_worth');
  const [masked, setMasked] = useState(false);
  const [txFilter, setTxFilter] = useState<'all' | 'expense' | 'income'>('all');
  const [transactions, setTransactions] = useState<DemoTx[]>([...INITIAL_TXS]);
  const [addOpen, setAddOpen] = useState(false);
  const [newMerchant, setNewMerchant] = useState('');
  const [newAmount, setNewAmount] = useState('');
  const [voiceToast, setVoiceToast] = useState<string | null>(null);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.data && e.data.type === 'pochette-demo-theme') {
        if (e.data.theme === 'dark' || e.data.theme === 'light') {
          setTheme(e.data.theme);
        }
        if (
          e.data.accent === 'jade' ||
          e.data.accent === 'slate' ||
          e.data.accent === 'bronze' ||
          e.data.accent === 'graphite'
        ) {
          setAccentId(e.data.accent);
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const isDark = theme === 'dark';
  const accentSet = ACCENTS[accentId];
  const accent = isDark ? accentSet.dark : accentSet.light;
  const accentSoft = isDark ? accentSet.softDark : accentSet.softLight;

  const bg = isDark ? '#09090B' : '#F4F5F7';
  const surface = isDark ? '#141519' : '#FFFFFF';
  const surfaceSubtle = isDark ? '#1B1C22' : '#F1F2F4';
  const ink = isDark ? '#F4F4F5' : '#09090B';
  const muted = isDark ? '#A1A1AA' : '#52525B';
  const hairline = isDark ? 'rgba(255,255,255,0.09)' : 'rgba(15,23,42,0.08)';

  const filteredTxs =
    txFilter === 'all' ? transactions : transactions.filter((t) => t.type === txFilter);

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(newAmount);
    if (!newMerchant.trim() || Number.isNaN(amt) || amt <= 0) return;
    const item: DemoTx = {
      id: String(Date.now()),
      merchant: newMerchant.trim(),
      category: 'General',
      wallet: 'Everyday',
      date: 'Just now',
      amount: `-$${amt.toFixed(2)}`,
      type: 'expense',
    };
    setTransactions((prev) => [item, ...prev]);
    setNewMerchant('');
    setNewAmount('');
    setAddOpen(false);
    setTab('activity');
  };

  const handleVoiceDemo = () => {
    setVoiceToast('“Coffee $4.50 from Everyday” — Draft added');
    setTransactions((prev) => [
      {
        id: String(Date.now()),
        merchant: 'Specialty Coffee',
        category: 'Dining',
        wallet: 'Everyday',
        date: 'Just now',
        amount: '-$4.50',
        type: 'expense',
      },
      ...prev,
    ]);
    window.setTimeout(() => setVoiceToast(null), 2600);
  };

  return (
    <div
      className="w-full h-screen flex flex-col overflow-hidden select-none transition-colors duration-200"
      style={{
        backgroundColor: bg,
        color: ink,
        fontFamily: '"PochetteSans", "DM Sans", -apple-system, sans-serif',
      }}
    >
      {/* Top App Header */}
      <header
        className="shrink-0 px-4 pt-3 pb-2.5 flex items-center justify-between border-b"
        style={{ backgroundColor: surface, borderColor: hairline }}
      >
        <div className="flex items-center gap-2">
          {tab === 'home' ? (
            <PochetteLockup className="text-[17px]" color={ink} />
          ) : (
            <span
              className="text-[16px] font-bold tracking-[-0.025em]"
              style={{ fontFamily: '"PochetteDisplay", "Montserrat", sans-serif' }}
            >
              {tab === 'activity' ? 'Activity' : tab === 'insights' ? 'Insights' : 'Accounts'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span
            className="text-[10px] font-medium px-2 py-0.5 rounded-full"
            style={{ backgroundColor: surfaceSubtle, color: muted }}
          >
            Dec 2026
          </span>
          <button
            type="button"
            onClick={() => setMasked((m) => !m)}
            aria-label={masked ? 'Show balances' : 'Hide balances'}
            className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer"
            style={{ backgroundColor: surfaceSubtle, color: ink }}
          >
            {masked ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          </button>
        </div>
      </header>

      {/* Voice Toast */}
      {voiceToast && (
        <div
          className="mx-4 mt-2.5 px-3 py-2 rounded-[10px] text-[11px] font-medium flex items-center gap-2"
          style={{ backgroundColor: accentSoft, color: accent }}
        >
          <Check className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{voiceToast}</span>
        </div>
      )}

      {/* Main Scrollable Screen */}
      <main className="flex-1 overflow-y-auto px-4 pt-3.5 pb-24 space-y-4">
        {tab === 'home' && (
          <>
            {/* CarbonFiber HeroCard */}
            <div
              className="rounded-[18px] p-4 text-white relative overflow-hidden"
              style={{
                background: 'linear-gradient(138deg, #23242A 0%, #111216 58%, #08090C 100%)',
                boxShadow: '0 14px 28px -10px rgba(0,0,0,0.45)',
                border: '1px solid rgba(255,255,255,0.12)',
              }}
            >
              <div className="flex items-center justify-between">
                <div className="inline-flex rounded-[6px] bg-white/10 p-0.5 text-[10px] font-medium">
                  <button
                    type="button"
                    onClick={() => setBalanceMode('net_worth')}
                    className={`px-2.5 py-1 rounded-[4px] cursor-pointer transition-colors ${
                      balanceMode === 'net_worth' ? 'bg-white text-black' : 'text-white/70'
                    }`}
                  >
                    Net Worth
                  </button>
                  <button
                    type="button"
                    onClick={() => setBalanceMode('spending')}
                    className={`px-2.5 py-1 rounded-[4px] cursor-pointer transition-colors ${
                      balanceMode === 'spending' ? 'bg-white text-black' : 'text-white/70'
                    }`}
                  >
                    Spending
                  </button>
                </div>
                <PochetteMark className="w-3.5 h-3.5" color="rgba(255,255,255,0.8)" />
              </div>

              <div className="mt-3 text-[28px] font-bold tracking-[-0.03em] tabular-nums leading-none">
                {masked ? '••••••' : balanceMode === 'net_worth' ? '$24,890.40' : '$2,140.80'}
              </div>
              <div className="mt-1 text-[10.5px] font-medium tabular-nums" style={{ color: accent }}>
                {masked ? '••%' : balanceMode === 'net_worth' ? '+4.8% this month' : '-12% vs last month'}
              </div>

              <svg viewBox="0 0 220 40" className="mt-3 w-full h-9 overflow-visible" aria-hidden="true">
                <path
                  d={
                    balanceMode === 'net_worth'
                      ? 'M 0 34 C 30 30, 56 24, 92 22 C 128 20, 154 11, 184 9 C 200 8, 210 5, 220 3'
                      : 'M 0 32 C 34 20, 66 26, 102 18 C 138 10, 168 22, 220 14'
                  }
                  fill="none"
                  stroke={balanceMode === 'net_worth' ? accent : '#E4E4E7'}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <circle
                  cx="220"
                  cy={balanceMode === 'net_worth' ? 3 : 14}
                  r="3"
                  fill={balanceMode === 'net_worth' ? accent : '#E4E4E7'}
                />
              </svg>
            </div>

            {/* Ask Pochette Voice Bar */}
            <div
              className="rounded-[14px] px-3.5 py-2.5 flex items-center justify-between border"
              style={{ backgroundColor: surface, borderColor: hairline }}
            >
              <div className="flex items-center gap-2">
                <PochetteMark className="w-4 h-4" color={ink} />
                <span className="text-[12.5px] font-medium">Ask Pochette</span>
              </div>
              <button
                type="button"
                onClick={handleVoiceDemo}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer"
                style={{ backgroundColor: accentSoft, color: accent }}
              >
                <Mic className="w-3 h-3" />
                <span>Voice</span>
              </button>
            </div>

            {/* Accounts Horizontal Strip */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[12px] font-semibold">Accounts</span>
                <button
                  type="button"
                  onClick={() => setTab('accounts')}
                  className="text-[11px] font-medium cursor-pointer"
                  style={{ color: accent }}
                >
                  Manage
                </button>
              </div>
              <div className="flex gap-2.5 overflow-x-auto pb-1">
                {DEMO_WALLETS.slice(0, 3).map((w) => {
                  const pal = APP_WALLET_CARD_PALETTES[w.color];
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => setTab('accounts')}
                      className="shrink-0 w-[186px] h-[112px] rounded-[14px] p-3 text-left relative overflow-hidden flex flex-col justify-between cursor-pointer"
                      style={{
                        background: `linear-gradient(135deg, ${pal.bg[0]}, ${pal.bg[1]}, ${pal.bg[2]})`,
                        color: pal.text,
                      }}
                    >
                      <AppWalletCardPatternLayer pattern={w.pattern} palette={pal} />
                      <div className="relative z-10 flex items-center justify-between text-[9px] uppercase tracking-[0.05em]">
                        <PochetteMark className="w-3 h-3" color={pal.text} />
                        <span style={{ color: pal.muted }}>{w.currency}</span>
                      </div>
                      <div className="relative z-10">
                        <div className="text-[10px]" style={{ color: pal.muted }}>
                          {w.name}
                        </div>
                        <div className="text-[16px] font-bold tabular-nums leading-tight">
                          {masked ? '••••••' : w.balance}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 4 KPI Pills */}
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { label: 'Income', value: masked ? '••••' : '$4,850', accentVal: true },
                { label: 'Expenses', value: masked ? '••••' : '$2,141', accentVal: false },
                { label: 'Net Savings', value: masked ? '••••' : '+$2,709', accentVal: true },
                { label: 'Savings Rate', value: masked ? '••%' : '55.9%', accentVal: true },
              ].map((kpi) => (
                <button
                  key={kpi.label}
                  type="button"
                  onClick={() => setTab('insights')}
                  className="rounded-[14px] p-3 border text-left cursor-pointer"
                  style={{ backgroundColor: surface, borderColor: hairline }}
                >
                  <div className="text-[10px]" style={{ color: muted }}>
                    {kpi.label}
                  </div>
                  <div
                    className="mt-1 text-[16px] font-bold tabular-nums"
                    style={{ color: kpi.accentVal ? accent : ink }}
                  >
                    {kpi.value}
                  </div>
                </button>
              ))}
            </div>

            {/* Recent Activity */}
            <div
              className="rounded-[14px] p-3.5 border space-y-3"
              style={{ backgroundColor: surface, borderColor: hairline }}
            >
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold">Recent Activity</span>
                <button
                  type="button"
                  onClick={() => setTab('activity')}
                  className="text-[11px] font-medium cursor-pointer"
                  style={{ color: accent }}
                >
                  See all
                </button>
              </div>
              {transactions.slice(0, 4).map((tx) => (
                <div key={tx.id} className="flex items-center justify-between text-[12px]">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{tx.merchant}</div>
                    <div className="text-[10px]" style={{ color: muted }}>
                      {tx.category} · {tx.wallet} · {tx.date}
                    </div>
                  </div>
                  <span
                    className="font-semibold tabular-nums shrink-0"
                    style={{ color: tx.type === 'income' ? accent : ink }}
                  >
                    {masked ? '••••' : tx.amount}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === 'activity' && (
          <div className="space-y-3">
            <div className="inline-flex rounded-[8px] p-0.5 border" style={{ backgroundColor: surface, borderColor: hairline }}>
              {(['all', 'expense', 'income'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setTxFilter(f)}
                  className="px-3 py-1 rounded-[6px] text-[11px] font-medium capitalize cursor-pointer"
                  style={
                    txFilter === f
                      ? { backgroundColor: accent, color: isDark ? '#041A12' : '#FFFFFF' }
                      : { color: muted }
                  }
                >
                  {f}
                </button>
              ))}
            </div>

            <div
              className="rounded-[14px] divide-y border overflow-hidden"
              style={{ backgroundColor: surface, borderColor: hairline }}
            >
              {filteredTxs.map((tx) => (
                <div
                  key={tx.id}
                  className="px-3.5 py-3 flex items-center justify-between text-[12px]"
                  style={{ borderColor: hairline }}
                >
                  <div>
                    <div className="font-medium">{tx.merchant}</div>
                    <div className="text-[10px]" style={{ color: muted }}>
                      {tx.category} · {tx.wallet} · {tx.date}
                    </div>
                  </div>
                  <span
                    className="font-semibold tabular-nums"
                    style={{ color: tx.type === 'income' ? accent : ink }}
                  >
                    {masked ? '••••' : tx.amount}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'insights' && (
          <div className="space-y-3">
            <div
              className="rounded-[14px] p-4 border space-y-3"
              style={{ backgroundColor: surface, borderColor: hairline }}
            >
              <div className="flex items-center justify-between text-[11px]">
                <span style={{ color: muted }}>Monthly Spending</span>
                <span className="font-semibold" style={{ color: accent }}>
                  55.9% saved
                </span>
              </div>
              <div className="text-[24px] font-bold tabular-nums">
                {masked ? '••••••' : '$2,140.80'}
              </div>
              <div className="space-y-2.5 pt-2">
                {[
                  { name: 'Housing & Bills', pct: 46, amt: '$980' },
                  { name: 'Dining & Coffee', pct: 19, amt: '$412' },
                  { name: 'Groceries', pct: 17, amt: '$368' },
                  { name: 'Transport & Fuel', pct: 12, amt: '$245' },
                ].map((c) => (
                  <div key={c.name} className="text-[11px]">
                    <div className="flex justify-between mb-1">
                      <span>{c.name}</span>
                      <span className="tabular-nums" style={{ color: muted }}>
                        {masked ? '•••' : c.amt} · {c.pct}%
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: surfaceSubtle }}>
                      <div className="h-full rounded-full" style={{ width: `${c.pct}%`, backgroundColor: accent }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div
              className="rounded-[14px] p-4 border space-y-2.5"
              style={{ backgroundColor: surface, borderColor: hairline }}
            >
              <div className="text-[12px] font-semibold">Savings Goals</div>
              {[
                { name: 'Emergency Reserve', saved: '$8,400 / $10,000', pct: 84 },
                { name: 'Mediterranean Trip', saved: '€2,100 / €3,000', pct: 70 },
              ].map((g) => (
                <div key={g.name} className="text-[11px]">
                  <div className="flex justify-between mb-1">
                    <span>{g.name}</span>
                    <span className="tabular-nums" style={{ color: muted }}>
                      {masked ? '••••' : g.saved}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: surfaceSubtle }}>
                    <div className="h-full rounded-full" style={{ width: `${g.pct}%`, backgroundColor: accent }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'accounts' && (
          <div className="space-y-3">
            {DEMO_WALLETS.map((w) => {
              const pal = APP_WALLET_CARD_PALETTES[w.color];
              return (
                <div
                  key={w.id}
                  className="w-full h-[132px] rounded-[16px] p-4 relative overflow-hidden flex flex-col justify-between"
                  style={{
                    background: `linear-gradient(135deg, ${pal.bg[0]}, ${pal.bg[1]}, ${pal.bg[2]})`,
                    color: pal.text,
                  }}
                >
                  <AppWalletCardPatternLayer pattern={w.pattern} palette={pal} />
                  <div className="relative z-10 flex items-center justify-between text-[10px] uppercase tracking-[0.06em]">
                    <PochetteMark className="w-4 h-4" color={pal.text} />
                    <span style={{ color: pal.muted }}>
                      {w.type} · {w.currency}
                    </span>
                  </div>
                  <div className="relative z-10">
                    <div className="text-[11px]" style={{ color: pal.muted }}>
                      {w.name}
                    </div>
                    <div className="text-[20px] font-bold tabular-nums leading-tight">
                      {masked ? '••••••' : w.balance}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Quick Add Expense Sheet */}
      {addOpen && (
        <div className="absolute inset-0 z-30 bg-black/50 flex items-end">
          <form
            onSubmit={handleQuickAdd}
            className="w-full rounded-t-[20px] p-4 space-y-3 border-t"
            style={{ backgroundColor: surface, borderColor: hairline }}
          >
            <div className="flex items-center justify-between">
              <span className="text-[14px] font-semibold">Add Demo Expense</span>
              <button type="button" onClick={() => setAddOpen(false)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              placeholder="Merchant (e.g. Coffee)"
              value={newMerchant}
              onChange={(e) => setNewMerchant(e.target.value)}
              className="w-full px-3 py-2 rounded-[10px] text-[12px] border focus:outline-none"
              style={{ backgroundColor: surfaceSubtle, borderColor: hairline, color: ink }}
              required
            />
            <input
              type="number"
              step="0.01"
              placeholder="Amount in USD (e.g. 12.50)"
              value={newAmount}
              onChange={(e) => setNewAmount(e.target.value)}
              className="w-full px-3 py-2 rounded-[10px] text-[12px] border focus:outline-none"
              style={{ backgroundColor: surfaceSubtle, borderColor: hairline, color: ink }}
              required
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-[10px] text-[12px] font-semibold cursor-pointer"
              style={{ backgroundColor: accent, color: isDark ? '#041A12' : '#FFFFFF' }}
            >
              Save Expense
            </button>
          </form>
        </div>
      )}

      {/* Full Bottom Navigation Bar */}
      <nav
        aria-label="Demo app navigation"
        className="shrink-0 px-3 py-2 border-t flex items-center justify-around"
        style={{ backgroundColor: surface, borderColor: hairline }}
      >
        {(
          [
            { id: 'home', label: 'Home', Icon: Home },
            { id: 'activity', label: 'Activity', Icon: Activity },
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className="flex flex-col items-center gap-0.5 px-2 py-1 text-[10px] font-medium cursor-pointer"
              style={{ color: active ? accent : muted }}
            >
              <Icon className="w-4 h-4" />
              <span>{label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setAddOpen(true)}
          aria-label="Add transaction"
          className="w-10 h-10 -mt-3 rounded-full flex items-center justify-center shadow-lg cursor-pointer"
          style={{ backgroundColor: accent, color: isDark ? '#041A12' : '#FFFFFF' }}
        >
          <Plus className="w-5 h-5" />
        </button>

        {(
          [
            { id: 'insights', label: 'Insights', Icon: BarChart3 },
            { id: 'accounts', label: 'Accounts', Icon: CreditCard },
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className="flex flex-col items-center gap-0.5 px-2 py-1 text-[10px] font-medium cursor-pointer"
              style={{ color: active ? accent : muted }}
            >
              <Icon className="w-4 h-4" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
