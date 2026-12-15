import type { Category } from '@/types/domain';

type DefaultCategorySeed = Omit<
  Category,
  'createdAt' | 'updatedAt' | 'version' | 'deletedAt'
>;

export const DEFAULT_CATEGORIES: readonly DefaultCategorySeed[] = [
  // Expenses
  { id: 'cat_restaurants', name: 'Restaurants & Cafés', kind: 'expense', icon: 'utensils', color: '#D97757', parentId: null, sortOrder: 1, isSystem: true, isArchived: false },
  { id: 'cat_groceries', name: 'Groceries', kind: 'expense', icon: 'shopping-cart', color: '#34A87E', parentId: null, sortOrder: 2, isSystem: true, isArchived: false },
  { id: 'cat_fuel', name: 'Fuel', kind: 'expense', icon: 'fuel', color: '#C98A3A', parentId: null, sortOrder: 3, isSystem: true, isArchived: false },
  { id: 'cat_car_maint', name: 'Car Maintenance', kind: 'expense', icon: 'wrench', color: '#6E7A8A', parentId: null, sortOrder: 4, isSystem: true, isArchived: false },
  { id: 'cat_car_ins', name: 'Car Insurance', kind: 'expense', icon: 'shield-check', color: '#4E7AA8', parentId: null, sortOrder: 5, isSystem: true, isArchived: false },
  { id: 'cat_transport', name: 'Transportation', kind: 'expense', icon: 'car', color: '#5A85B5', parentId: null, sortOrder: 6, isSystem: true, isArchived: false },
  { id: 'cat_parking', name: 'Parking', kind: 'expense', icon: 'parking', color: '#788496', parentId: null, sortOrder: 7, isSystem: true, isArchived: false },
  { id: 'cat_shopping', name: 'Shopping', kind: 'expense', icon: 'shopping-bag', color: '#9D6EB8', parentId: null, sortOrder: 8, isSystem: true, isArchived: false },
  { id: 'cat_subscriptions', name: 'Subscriptions', kind: 'expense', icon: 'repeat', color: '#6E74C9', parentId: null, sortOrder: 9, isSystem: true, isArchived: false },
  { id: 'cat_entertainment', name: 'Entertainment', kind: 'expense', icon: 'film', color: '#B86E8E', parentId: null, sortOrder: 10, isSystem: true, isArchived: false },
  { id: 'cat_education', name: 'University & Education', kind: 'expense', icon: 'graduation-cap', color: '#4F7FA6', parentId: null, sortOrder: 11, isSystem: true, isArchived: false },
  { id: 'cat_health', name: 'Health', kind: 'expense', icon: 'heart-pulse', color: '#C95A5A', parentId: null, sortOrder: 12, isSystem: true, isArchived: false },
  { id: 'cat_fitness', name: 'Gym & Fitness', kind: 'expense', icon: 'dumbbell', color: '#3E9A7A', parentId: null, sortOrder: 13, isSystem: true, isArchived: false },
  { id: 'cat_utilities', name: 'Bills & Utilities', kind: 'expense', icon: 'zap', color: '#B8943E', parentId: null, sortOrder: 14, isSystem: true, isArchived: false },
  { id: 'cat_housing', name: 'Housing', kind: 'expense', icon: 'home', color: '#7A6F64', parentId: null, sortOrder: 15, isSystem: true, isArchived: false },
  { id: 'cat_travel', name: 'Travel', kind: 'expense', icon: 'plane', color: '#4B8EA3', parentId: null, sortOrder: 16, isSystem: true, isArchived: false },
  { id: 'cat_gifts', name: 'Gifts', kind: 'expense', icon: 'gift', color: '#B36B7C', parentId: null, sortOrder: 17, isSystem: true, isArchived: false },
  { id: 'cat_personal', name: 'Personal Care', kind: 'expense', icon: 'bath', color: '#8C7A9E', parentId: null, sortOrder: 18, isSystem: true, isArchived: false },
  { id: 'cat_other_expense', name: 'Other Expenses', kind: 'expense', icon: 'layers', color: '#71717A', parentId: null, sortOrder: 19, isSystem: true, isArchived: false },

  // Income
  { id: 'cat_salary', name: 'Salary', kind: 'income', icon: 'briefcase', color: '#2D9D78', parentId: null, sortOrder: 101, isSystem: true, isArchived: false },
  { id: 'cat_freelance', name: 'Freelance Income', kind: 'income', icon: 'laptop', color: '#3E8E8E', parentId: null, sortOrder: 102, isSystem: true, isArchived: false },
  { id: 'cat_bonuses', name: 'Bonuses', kind: 'income', icon: 'award', color: '#B8903D', parentId: null, sortOrder: 103, isSystem: true, isArchived: false },
  { id: 'cat_other_income', name: 'Other Income', kind: 'income', icon: 'coins', color: '#648E74', parentId: null, sortOrder: 104, isSystem: true, isArchived: false },
];

export const DEFAULT_APP_SETTINGS = {
  hasCompletedOnboarding: false,
  baseCurrency: 'USD',
  appearanceMode: 'system' as const,
  accentPreset: 'jade' as const,
  heroCardStyle: 'carbon_classic' as const,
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
};
