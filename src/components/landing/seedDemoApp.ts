import { useFinanceStore } from '@/store/useFinanceStore';
import { formatWalletCardStyle } from '@/theme/cardStyles';
import type { AccentPreset, AppearanceMode } from '@/types/domain';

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
