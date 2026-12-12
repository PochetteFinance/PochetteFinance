/**
 * Structured English text catalog for Pochette.
 * Designed for straightforward future localization without architectural rewrites.
 */
export const en = {
  brand: {
    name: 'Pochette',
    tagline: 'Precision personal finance.',
  },
  tabs: {
    home: 'Home',
    activity: 'Activity',
    add: 'Add',
    insights: 'Insights',
    more: 'More',
  },
  home: {
    availableBalance: 'Available Balance',
    netWorth: 'Net Worth',
    income: 'Income',
    expenses: 'Expenses',
    netSavings: 'Net Savings',
    savingsRate: 'Savings Rate',
    wallets: 'Wallets',
    monthlyBudget: 'Monthly Budget',
    recentActivity: 'Recent Activity',
    spendingByCategory: 'Top Spending',
    upcomingBills: 'Upcoming Payments',
    insights: 'Financial Insights',
    savingsGoals: 'Savings Goals',
    seeAll: 'See All',
    noTransactions: 'No activity recorded yet',
    noTransactionsHint: 'Tap + below to record your first transaction in seconds.',
  },
  entry: {
    quickMode: 'Quick',
    detailedMode: 'Detailed',
    expense: 'Expense',
    income: 'Income',
    transfer: 'Transfer',
    adjustment: 'Adjustment',
    save: 'Save',
    saveAndAddAnother: 'Save & Add Another',
    selectCategory: 'Category',
    selectAccount: 'Account',
    destinationAccount: 'To Account',
    rateRequired: 'Exchange rate needed',
    rateRequiredHint: 'Set a rate to convert into your reporting currency.',
  },
  activity: {
    title: 'Activity',
    searchPlaceholder: 'Search merchants, notes, tags...',
    filters: 'Filters',
    clearFilters: 'Clear',
    deletedUndo: 'Transaction deleted',
    undo: 'Undo',
  },
  common: {
    cancel: 'Cancel',
    done: 'Done',
    save: 'Save',
    delete: 'Delete',
    edit: 'Edit',
    archive: 'Archive',
    confirm: 'Confirm',
    skip: 'Skip',
    add: 'Add',
    unavailable: 'Rate unavailable',
  },
} as const;

export type TranslationCatalog = typeof en;
