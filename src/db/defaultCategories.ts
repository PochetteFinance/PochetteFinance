import type { Category } from '@/types/domain';

type DefaultCategorySeed = Omit<
  Category,
  'createdAt' | 'updatedAt' | 'version' | 'deletedAt'
>;

export const DEFAULT_CATEGORIES: readonly DefaultCategorySeed[] = [
  // Expenses (top 5 reflect everyday spending before usage-based ranking kicks in)
  { id: 'cat_restaurants', name: 'Restaurants & Cafés', kind: 'expense', icon: 'utensils', color: '#D97757', parentId: null, sortOrder: 1, isSystem: true, isArchived: false },
  { id: 'cat_groceries', name: 'Groceries', kind: 'expense', icon: 'shopping-cart', color: '#34A87E', parentId: null, sortOrder: 2, isSystem: true, isArchived: false },
  { id: 'cat_fuel', name: 'Fuel', kind: 'expense', icon: 'fuel', color: '#C98A3A', parentId: null, sortOrder: 3, isSystem: true, isArchived: false },
  { id: 'cat_shopping', name: 'Shopping', kind: 'expense', icon: 'shopping-bag', color: '#9D6EB8', parentId: null, sortOrder: 4, isSystem: true, isArchived: false },
  { id: 'cat_utilities', name: 'Bills & Utilities', kind: 'expense', icon: 'zap', color: '#B8943E', parentId: null, sortOrder: 5, isSystem: true, isArchived: false },
  { id: 'cat_transport', name: 'Transportation', kind: 'expense', icon: 'car', color: '#5A85B5', parentId: null, sortOrder: 6, isSystem: true, isArchived: false },
  { id: 'cat_subscriptions', name: 'Subscriptions', kind: 'expense', icon: 'repeat', color: '#6E74C9', parentId: null, sortOrder: 7, isSystem: true, isArchived: false },
  { id: 'cat_entertainment', name: 'Entertainment', kind: 'expense', icon: 'film', color: '#B86E8E', parentId: null, sortOrder: 8, isSystem: true, isArchived: false },
  { id: 'cat_health', name: 'Health', kind: 'expense', icon: 'heart-pulse', color: '#C95A5A', parentId: null, sortOrder: 9, isSystem: true, isArchived: false },
  { id: 'cat_fitness', name: 'Gym & Fitness', kind: 'expense', icon: 'dumbbell', color: '#3E9A7A', parentId: null, sortOrder: 10, isSystem: true, isArchived: false },
  { id: 'cat_car_maint', name: 'Car Maintenance', kind: 'expense', icon: 'wrench', color: '#6E7A8A', parentId: null, sortOrder: 11, isSystem: true, isArchived: false },
  { id: 'cat_car_ins', name: 'Car Insurance', kind: 'expense', icon: 'shield-check', color: '#4E7AA8', parentId: null, sortOrder: 12, isSystem: true, isArchived: false },
  { id: 'cat_parking', name: 'Parking', kind: 'expense', icon: 'parking', color: '#788496', parentId: null, sortOrder: 13, isSystem: true, isArchived: false },
  { id: 'cat_education', name: 'University & Education', kind: 'expense', icon: 'graduation-cap', color: '#4F7FA6', parentId: null, sortOrder: 14, isSystem: true, isArchived: false },
  { id: 'cat_housing', name: 'Housing', kind: 'expense', icon: 'home', color: '#7A6F64', parentId: null, sortOrder: 15, isSystem: true, isArchived: false },
  { id: 'cat_travel', name: 'Travel', kind: 'expense', icon: 'plane', color: '#4B8EA3', parentId: null, sortOrder: 16, isSystem: true, isArchived: false },
  { id: 'cat_gifts', name: 'Gifts', kind: 'expense', icon: 'gift', color: '#B36B7C', parentId: null, sortOrder: 17, isSystem: true, isArchived: false },
  { id: 'cat_personal', name: 'Personal Care', kind: 'expense', icon: 'bath', color: '#8C7A9E', parentId: null, sortOrder: 18, isSystem: true, isArchived: false },
  { id: 'cat_pets', name: 'Pets & Animals', kind: 'expense', icon: 'paw-print', color: '#C07D53', parentId: null, sortOrder: 19, isSystem: true, isArchived: false },
  { id: 'cat_coffee', name: 'Coffee & Drinks', kind: 'expense', icon: 'coffee', color: '#9C6B49', parentId: null, sortOrder: 20, isSystem: true, isArchived: false },
  { id: 'cat_clothing', name: 'Clothing & Apparel', kind: 'expense', icon: 'shirt', color: '#A36F9E', parentId: null, sortOrder: 21, isSystem: true, isArchived: false },
  { id: 'cat_telecom', name: 'Phone & Internet', kind: 'expense', icon: 'wifi', color: '#4C82B0', parentId: null, sortOrder: 22, isSystem: true, isArchived: false },
  { id: 'cat_electronics', name: 'Electronics & Tech', kind: 'expense', icon: 'smartphone', color: '#547AA5', parentId: null, sortOrder: 23, isSystem: true, isArchived: false },
  { id: 'cat_home_goods', name: 'Home & Furniture', kind: 'expense', icon: 'package', color: '#8A7560', parentId: null, sortOrder: 24, isSystem: true, isArchived: false },
  { id: 'cat_charity', name: 'Charity & Donations', kind: 'expense', icon: 'heart', color: '#C4687A', parentId: null, sortOrder: 25, isSystem: true, isArchived: false },
  { id: 'cat_taxes', name: 'Taxes & Fees', kind: 'expense', icon: 'receipt', color: '#767E8A', parentId: null, sortOrder: 26, isSystem: true, isArchived: false },
  { id: 'cat_other_expense', name: 'Other Expenses', kind: 'expense', icon: 'layers', color: '#71717A', parentId: null, sortOrder: 99, isSystem: true, isArchived: false },

  // Income
  { id: 'cat_salary', name: 'Salary', kind: 'income', icon: 'briefcase', color: '#2D9D78', parentId: null, sortOrder: 101, isSystem: true, isArchived: false },
  { id: 'cat_freelance', name: 'Freelance Income', kind: 'income', icon: 'laptop', color: '#3E8E8E', parentId: null, sortOrder: 102, isSystem: true, isArchived: false },
  { id: 'cat_bonuses', name: 'Bonuses', kind: 'income', icon: 'award', color: '#B8903D', parentId: null, sortOrder: 103, isSystem: true, isArchived: false },
  { id: 'cat_investments_income', name: 'Investments & Dividends', kind: 'income', icon: 'trending-up', color: '#2E8F7B', parentId: null, sortOrder: 104, isSystem: true, isArchived: false },
  { id: 'cat_refunds', name: 'Refunds & Cashback', kind: 'income', icon: 'hand-coins', color: '#4D8F82', parentId: null, sortOrder: 105, isSystem: true, isArchived: false },
  { id: 'cat_gifts_income', name: 'Gifts Received', kind: 'income', icon: 'gift', color: '#9E6B8A', parentId: null, sortOrder: 106, isSystem: true, isArchived: false },
  { id: 'cat_other_income', name: 'Other Income', kind: 'income', icon: 'coins', color: '#648E74', parentId: null, sortOrder: 199, isSystem: true, isArchived: false },
];

export const DEFAULT_APP_SETTINGS = {
  hasCompletedOnboarding: false,
  baseCurrency: 'USD',
  appearanceMode: 'system' as const,
  accentPreset: 'jade' as const,
  heroCardStyle: 'blank' as const,
  hideBalances: false,
  appLockEnabled: false,
  biometricsEnabled: false,
  autoLockTimeoutSec: 60,
  hideNotificationAmounts: false,
  notifications: {
    bills: true,
    recurring: true,
    budgetThresholds: true,
    budgetOverruns: true,
    dailyReminder: false,
    dailyReminderHour: 20,
    goalMilestones: true,
    vehicleMaintenance: true,
  },
  aiConsentGranted: false,
  aiProviderEndpoint: null,
  cloudSyncEnabled: true,
  lastSyncedAt: null,
  lastUsedAccountId: null,
  lastUsedCurrency: 'USD',
  recentCategoryIds: [] as string[],
  includeIousInNetWorth: false,
};
