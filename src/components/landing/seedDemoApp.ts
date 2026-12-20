import { useFinanceStore } from '@/store/useFinanceStore';
import { useInvestmentStore } from '@/store/useInvestmentStore';
import { formatWalletCardStyle } from '@/theme/cardStyles';
import type { AccentPreset, AppearanceMode } from '@/types/domain';
import { toDateKey } from '@/utils/date';

let seeded = false;

export async function seedIsolatedWebDemo(
  initialTheme: AppearanceMode,
  initialAccent: AccentPreset,
): Promise<void> {
  if (seeded) return;
  seeded = true;

  const store = useFinanceStore.getState();
  if (store.accounts.length > 0) return;

  await store.completeOnboarding({
    baseCurrency: 'USD',
    appearanceMode: initialTheme,
    accentPreset: initialAccent,
    heroCardStyle: 'leather_black',
    hideBalances: false,
    appLockEnabled: false,
    biometricsEnabled: false,
    acceptedTermsVersion: '2026-12-15',
    acceptedTermsAt: new Date().toISOString(),
    initialAccount: {
      name: 'Everyday',
      type: 'debit',
      currencyCode: 'USD',
      openingBalanceMinor: 154700,
      icon: 'landmark',
      cardStyle: formatWalletCardStyle('obsidian', 'guilloche'),
      includeInNetWorth: true,
    },
    initialRates: [
      { fromCurrency: 'USD', toCurrency: 'LBP', rate: 89500 },
      { fromCurrency: 'USD', toCurrency: 'EUR', rate: 0.92 },
    ],
  });

  const afterOnboard = useFinanceStore.getState();
  const everyday = afterOnboard.accounts[0];

  const cashAcc = await afterOnboard.addAccount({
    name: 'Cash',
    type: 'cash',
    currencyCode: 'LBP',
    openingBalanceMinor: 3580000,
    icon: 'wallet',
    cardStyle: formatWalletCardStyle('silver', 'geometric'),
    includeInNetWorth: true,
  });

  const travelAcc = await afterOnboard.addAccount({
    name: 'Travel',
    type: 'savings',
    currencyCode: 'EUR',
    openingBalanceMinor: 210000,
    icon: 'plane',
    cardStyle: formatWalletCardStyle('jade', 'mesh'),
    includeInNetWorth: true,
  });

  const cats = useFinanceStore.getState().categories;
  const pickCat = (kind: 'expense' | 'income', match: RegExp) =>
    cats.find((c) => c.kind === kind && match.test(c.name))?.id ??
    cats.find((c) => c.kind === kind)?.id ??
    null;

  const now = new Date();
  const isoDaysAgo = (days: number) => {
    const d = new Date(now.getTime() - days * 86400000);
    return d.toISOString();
  };

  if (everyday) {
    await useFinanceStore.getState().addTransaction({
      type: 'income',
      accountId: everyday.id,
      amountMinor: 64000,
      currencyCode: 'USD',
      categoryId: pickCat('income', /freelance|salary|income/i),
      merchant: 'Design retainer',
      notes: 'Monthly advisory',
      occurredAt: isoDaysAgo(25),
    });
    await useFinanceStore.getState().addTransaction({
      type: 'expense',
      accountId: everyday.id,
      amountMinor: 18500,
      currencyCode: 'USD',
      categoryId: pickCat('expense', /util|bill|housing/i),
      merchant: 'Utilities & fiber',
      notes: null,
      occurredAt: isoDaysAgo(20),
    });
    await useFinanceStore.getState().addTransaction({
      type: 'income',
      accountId: everyday.id,
      amountMinor: 234500,
      currencyCode: 'USD',
      categoryId: pickCat('income', /salary|income/i),
      merchant: 'Salary',
      notes: 'Monthly payroll',
      occurredAt: isoDaysAgo(14),
    });
    await useFinanceStore.getState().addTransaction({
      type: 'expense',
      accountId: everyday.id,
      amountMinor: 9200,
      currencyCode: 'USD',
      categoryId: pickCat('expense', /grocer/i),
      merchant: 'Organic market',
      notes: null,
      occurredAt: isoDaysAgo(9),
    });
    await useFinanceStore.getState().addTransaction({
      type: 'expense',
      accountId: everyday.id,
      amountMinor: 11000,
      currencyCode: 'USD',
      categoryId: pickCat('expense', /grocer/i),
      merchant: 'Weekly market',
      notes: null,
      occurredAt: isoDaysAgo(3),
    });
    await useFinanceStore.getState().addTransaction({
      type: 'expense',
      accountId: everyday.id,
      amountMinor: 8300,
      currencyCode: 'USD',
      categoryId: pickCat('expense', /dining|food|restaurant/i),
      merchant: 'Dinner',
      notes: null,
      occurredAt: isoDaysAgo(1),
    });
    await useFinanceStore.getState().addTransaction({
      type: 'expense',
      accountId: everyday.id,
      amountMinor: 2500,
      currencyCode: 'USD',
      categoryId: pickCat('expense', /fuel|transport/i),
      merchant: 'Fuel',
      notes: 'Logged with Pochette Voice',
      occurredAt: isoDaysAgo(0),
    });
    await useFinanceStore.getState().addTransaction({
      type: 'expense',
      accountId: everyday.id,
      amountMinor: 850,
      currencyCode: 'USD',
      categoryId: pickCat('expense', /coffee|dining|food/i),
      merchant: 'Corner Café',
      notes: null,
      occurredAt: isoDaysAgo(0),
    });
  }

  if (cashAcc) {
    await useFinanceStore.getState().addTransaction({
      type: 'expense',
      accountId: cashAcc.id,
      amountMinor: 420000,
      currencyCode: 'LBP',
      categoryId: pickCat('expense', /coffee|dining|food/i),
      merchant: 'Bakery & coffee',
      notes: null,
      occurredAt: isoDaysAgo(0),
    });
  }

  await useFinanceStore.getState().addBudget({
    name: 'Monthly essentials',
    period: 'monthly',
    amountMinor: 220000,
    currencyCode: 'USD',
    categoryId: null,
    alertThresholdPct: 80,
  });

  if (travelAcc) {
    await useFinanceStore.getState().addSavingsGoal({
      name: 'Summer in Italy',
      targetAmountMinor: 300000,
      currentAmountMinor: 210000,
      currencyCode: 'EUR',
      linkedAccountId: travelAcc.id,
      targetDate: '2027-06-01',
      icon: 'plane',
    });
  }
}

export async function seedPhoneDemoData(): Promise<{
  accounts: number;
  transactions: number;
  budgets: number;
  goals: number;
  recurring: number;
}> {
  const initialStore = useFinanceStore.getState();

  if (!initialStore.settings.hasCompletedOnboarding) {
    await initialStore.completeOnboarding({
      baseCurrency: 'USD',
      appearanceMode: initialStore.settings.appearanceMode,
      accentPreset: initialStore.settings.accentPreset,
      heroCardStyle: 'leather_black',
      hideBalances: false,
      appLockEnabled: false,
      biometricsEnabled: false,
      acceptedTermsVersion: '2026-12-15',
      acceptedTermsAt: new Date().toISOString(),
      initialAccount: {
        name: 'Everyday',
        type: 'debit',
        currencyCode: 'USD',
        openingBalanceMinor: 285000,
        icon: 'landmark',
        cardStyle: formatWalletCardStyle('obsidian', 'guilloche'),
        includeInNetWorth: true,
      },
      initialRates: [
        { fromCurrency: 'USD', toCurrency: 'LBP', rate: 89500 },
        { fromCurrency: 'USD', toCurrency: 'EUR', rate: 0.92 },
      ],
    });
  } else {
    await initialStore.setExchangeRate('USD', 'LBP', 89500, 'manual');
    await initialStore.setExchangeRate('USD', 'EUR', 0.92, 'manual');
  }

  let accountsCreated = 0;
  const ensureAccount = async (
    name: string,
    create: () => Promise<ReturnType<typeof useFinanceStore.getState>['accounts'][number]>,
  ) => {
    const existing = useFinanceStore
      .getState()
      .accounts.find((a) => !a.isArchived && a.name.toLowerCase() === name.toLowerCase());
    if (existing) return existing;
    accountsCreated += 1;
    return create();
  };

  const everyday = await ensureAccount('Everyday', () =>
    useFinanceStore.getState().addAccount({
      name: 'Everyday',
      type: 'debit',
      currencyCode: 'USD',
      openingBalanceMinor: 285000,
      icon: 'landmark',
      cardStyle: formatWalletCardStyle('obsidian', 'guilloche'),
      includeInNetWorth: true,
    }),
  );

  const cashAcc = await ensureAccount('Cash', () =>
    useFinanceStore.getState().addAccount({
      name: 'Cash',
      type: 'cash',
      currencyCode: 'LBP',
      openingBalanceMinor: 5400000,
      icon: 'wallet',
      cardStyle: formatWalletCardStyle('silver', 'geometric'),
      includeInNetWorth: true,
    }),
  );

  const travelAcc = await ensureAccount('Travel', () =>
    useFinanceStore.getState().addAccount({
      name: 'Travel',
      type: 'savings',
      currencyCode: 'EUR',
      openingBalanceMinor: 240000,
      icon: 'plane',
      cardStyle: formatWalletCardStyle('jade', 'mesh'),
      includeInNetWorth: true,
    }),
  );

  const cats = useFinanceStore.getState().categories;
  const pickCat = (kind: 'expense' | 'income', match: RegExp) =>
    cats.find((c) => c.kind === kind && match.test(c.name))?.id ??
    cats.find((c) => c.kind === kind)?.id ??
    null;

  const now = new Date();
  const isoDaysAgo = (days: number, hour = 12) => {
    const d = new Date(now.getTime() - days * 86400000);
    d.setHours(hour, 15, 0, 0);
    return d.toISOString();
  };
  const dateDaysFromNow = (days: number) => toDateKey(new Date(now.getTime() + days * 86400000));

  const txSeeds: {
    type: 'expense' | 'income';
    accountId: string;
    amountMinor: number;
    currencyCode: string;
    categoryId: string | null;
    merchant: string;
    notes: string | null;
    occurredAt: string;
  }[] = [
    // Previous month
    { type: 'income', accountId: everyday.id, amountMinor: 315000, currencyCode: 'USD', categoryId: pickCat('income', /salary|income/i), merchant: 'Monthly Salary', notes: 'Direct deposit', occurredAt: isoDaysAgo(42, 9) },
    { type: 'expense', accountId: everyday.id, amountMinor: 95000, currencyCode: 'USD', categoryId: pickCat('expense', /housing|rent|home/i), merchant: 'Apartment Rent', notes: null, occurredAt: isoDaysAgo(40, 10) },
    { type: 'expense', accountId: everyday.id, amountMinor: 16400, currencyCode: 'USD', categoryId: pickCat('expense', /grocer/i), merchant: 'Fresh Market', notes: 'Weekly groceries', occurredAt: isoDaysAgo(36, 17) },
    { type: 'expense', accountId: everyday.id, amountMinor: 14800, currencyCode: 'USD', categoryId: pickCat('expense', /util|bill/i), merchant: 'Electricity & Fiber', notes: null, occurredAt: isoDaysAgo(34, 11) },
    { type: 'expense', accountId: everyday.id, amountMinor: 7200, currencyCode: 'USD', categoryId: pickCat('expense', /dining|food|restaurant/i), merchant: 'Bistro Mar', notes: 'Dinner with friends', occurredAt: isoDaysAgo(31, 20) },
    // Current month
    { type: 'income', accountId: everyday.id, amountMinor: 325000, currencyCode: 'USD', categoryId: pickCat('income', /salary|income/i), merchant: 'Monthly Salary', notes: 'Direct deposit', occurredAt: isoDaysAgo(16, 9) },
    { type: 'income', accountId: everyday.id, amountMinor: 78000, currencyCode: 'USD', categoryId: pickCat('income', /freelance|side|bonus/i), merchant: 'Design Retainer', notes: 'Product advisory', occurredAt: isoDaysAgo(13, 14) },
    { type: 'expense', accountId: everyday.id, amountMinor: 95000, currencyCode: 'USD', categoryId: pickCat('expense', /housing|rent|home/i), merchant: 'Apartment Rent', notes: null, occurredAt: isoDaysAgo(14, 10) },
    { type: 'expense', accountId: everyday.id, amountMinor: 15500, currencyCode: 'USD', categoryId: pickCat('expense', /util|bill/i), merchant: 'Utilities & Fiber', notes: null, occurredAt: isoDaysAgo(11, 12) },
    { type: 'expense', accountId: everyday.id, amountMinor: 11800, currencyCode: 'USD', categoryId: pickCat('expense', /grocer/i), merchant: 'Organic Market', notes: null, occurredAt: isoDaysAgo(9, 18) },
    { type: 'expense', accountId: everyday.id, amountMinor: 12900, currencyCode: 'USD', categoryId: pickCat('expense', /shop|cloth/i), merchant: 'Studio Apparel', notes: 'Jacket', occurredAt: isoDaysAgo(7, 15) },
    { type: 'expense', accountId: everyday.id, amountMinor: 4200, currencyCode: 'USD', categoryId: pickCat('expense', /health|pharm/i), merchant: 'City Pharmacy', notes: null, occurredAt: isoDaysAgo(6, 13) },
    { type: 'expense', accountId: everyday.id, amountMinor: 2499, currencyCode: 'USD', categoryId: pickCat('expense', /sub|entertain/i), merchant: 'Streaming & Cloud', notes: 'Monthly bundle', occurredAt: isoDaysAgo(5, 8) },
    { type: 'expense', accountId: everyday.id, amountMinor: 9600, currencyCode: 'USD', categoryId: pickCat('expense', /grocer/i), merchant: 'Weekly Market', notes: null, occurredAt: isoDaysAgo(3, 17) },
    { type: 'expense', accountId: everyday.id, amountMinor: 8300, currencyCode: 'USD', categoryId: pickCat('expense', /dining|food|restaurant/i), merchant: 'Olive & Salt', notes: 'Dinner', occurredAt: isoDaysAgo(1, 20) },
    { type: 'expense', accountId: everyday.id, amountMinor: 3500, currencyCode: 'USD', categoryId: pickCat('expense', /fuel|transport/i), merchant: 'Total Fuel', notes: 'Logged with Pochette Voice', occurredAt: isoDaysAgo(0, 11) },
    { type: 'expense', accountId: everyday.id, amountMinor: 850, currencyCode: 'USD', categoryId: pickCat('expense', /coffee|dining|food/i), merchant: 'Corner Café', notes: 'Iced latte', occurredAt: isoDaysAgo(0, 9) },
    { type: 'expense', accountId: cashAcc.id, amountMinor: 450000, currencyCode: 'LBP', categoryId: pickCat('expense', /coffee|dining|food/i), merchant: 'Bakery & Coffee', notes: null, occurredAt: isoDaysAgo(0, 8) },
  ];

  for (const tx of txSeeds) {
    await useFinanceStore.getState().addTransaction(tx);
  }

  let budgetsCreated = 0;
  const existingBudgets = useFinanceStore.getState().budgets;
  if (!existingBudgets.some((b) => b.name === 'Monthly Essentials')) {
    await useFinanceStore.getState().addBudget({
      name: 'Monthly Essentials',
      period: 'monthly',
      amountMinor: 240000,
      currencyCode: 'USD',
      categoryId: null,
      alertThresholdPct: 80,
    });
    budgetsCreated += 1;
  }
  const groceryCat = pickCat('expense', /grocer/i);
  if (groceryCat && !existingBudgets.some((b) => b.name === 'Groceries')) {
    await useFinanceStore.getState().addBudget({
      name: 'Groceries',
      period: 'monthly',
      amountMinor: 45000,
      currencyCode: 'USD',
      categoryId: groceryCat,
      alertThresholdPct: 80,
    });
    budgetsCreated += 1;
  }
  const diningCat = pickCat('expense', /dining|food|restaurant/i);
  if (diningCat && !existingBudgets.some((b) => b.name === 'Dining Out')) {
    await useFinanceStore.getState().addBudget({
      name: 'Dining Out',
      period: 'monthly',
      amountMinor: 30000,
      currencyCode: 'USD',
      categoryId: diningCat,
      alertThresholdPct: 80,
    });
    budgetsCreated += 1;
  }

  let goalsCreated = 0;
  const existingGoals = useFinanceStore.getState().savingsGoals;
  if (!existingGoals.some((g) => g.name === 'Summer in Italy')) {
    await useFinanceStore.getState().addSavingsGoal({
      name: 'Summer in Italy',
      targetAmountMinor: 350000,
      currentAmountMinor: 240000,
      currencyCode: 'EUR',
      linkedAccountId: travelAcc.id,
      targetDate: '2027-06-01',
      icon: 'plane',
    });
    goalsCreated += 1;
  }
  if (!existingGoals.some((g) => g.name === 'Emergency Reserve')) {
    await useFinanceStore.getState().addSavingsGoal({
      name: 'Emergency Reserve',
      targetAmountMinor: 1000000,
      currentAmountMinor: 620000,
      currencyCode: 'USD',
      linkedAccountId: everyday.id,
      targetDate: '2027-12-01',
      icon: 'shield',
    });
    goalsCreated += 1;
  }

  let recurringCreated = 0;
  const existingRules = useFinanceStore.getState().recurringRules;
  if (!existingRules.some((r) => r.title === 'Apartment Rent')) {
    await useFinanceStore.getState().addRecurringRule({
      title: 'Apartment Rent',
      type: 'expense',
      amountMinor: 95000,
      currencyCode: 'USD',
      categoryId: pickCat('expense', /housing|rent|home/i),
      accountId: everyday.id,
      frequency: 'monthly',
      startDate: dateDaysFromNow(5),
      reminderDaysBefore: 2,
      isSubscription: false,
    });
    recurringCreated += 1;
  }
  if (!existingRules.some((r) => r.title === 'Fiber & Mobile')) {
    await useFinanceStore.getState().addRecurringRule({
      title: 'Fiber & Mobile',
      type: 'expense',
      amountMinor: 6500,
      currencyCode: 'USD',
      categoryId: pickCat('expense', /util|bill/i),
      accountId: everyday.id,
      frequency: 'monthly',
      startDate: dateDaysFromNow(2),
      reminderDaysBefore: 1,
      isSubscription: true,
    });
    recurringCreated += 1;
  }
  if (!existingRules.some((r) => r.title === 'Streaming Bundle')) {
    await useFinanceStore.getState().addRecurringRule({
      title: 'Streaming Bundle',
      type: 'expense',
      amountMinor: 2499,
      currencyCode: 'USD',
      categoryId: pickCat('expense', /sub|entertain/i),
      accountId: everyday.id,
      frequency: 'monthly',
      startDate: dateDaysFromNow(9),
      reminderDaysBefore: 1,
      isSubscription: true,
    });
    recurringCreated += 1;
  }

  await useInvestmentStore.getState().loadDemoInvestments();

  return {
    accounts: accountsCreated,
    transactions: txSeeds.length,
    budgets: budgetsCreated,
    goals: goalsCreated,
    recurring: recurringCreated,
  };
}
