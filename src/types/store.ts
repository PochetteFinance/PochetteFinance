import type {
  Account,
  AccountCardStyle,
  AccountType,
  AppSettings,
  Budget,
  BudgetPeriod,
  Category,
  CategoryKind,
  ExchangeRate,
  GoalContribution,
  IouDirection,
  IouItem,
  IouPerson,
  IouSettlement,
  MonthlyReport,
  RecurrenceFrequency,
  RecurringOccurrence,
  RecurringRule,
  SavingsGoal,
  Transaction,
  TransactionType,
  Vehicle,
  VehicleExpenseKind,
} from './domain';

export interface CreateAccountInput {
  name: string;
  type: AccountType;
  currencyCode: string;
  openingBalanceMinor: number;
  creditLimitMinor?: number | null;
  icon?: string;
  cardStyle?: AccountCardStyle;
  includeInNetWorth?: boolean;
  notes?: string | null;
}

export interface CreateTransactionInput {
  id?: string;
  type: TransactionType;
  amountMinor: number;
  adjustmentSign?: 1 | -1 | null;
  currencyCode: string;
  exchangeRate?: number | null;
  accountId: string;
  toAccountId?: string | null;
  toAmountMinor?: number | null;
  toCurrencyCode?: string | null;
  categoryId?: string | null;
  subcategoryId?: string | null;
  merchant: string;
  notes?: string | null;
  tags?: string[];
  occurredAt?: string;
  recurringId?: string | null;
  recurringOccurrenceDate?: string | null;
  savingsGoalId?: string | null;
  vehicleId?: string | null;
  vehicleExpenseKind?: VehicleExpenseKind | null;
  fuelLiters?: number | null;
  fuelPricePerLiterMinor?: number | null;
  odometerKm?: number | null;
  isFullTank?: boolean | null;
  isExcludedFromReports?: boolean;
}

export interface CreateCategoryInput {
  name: string;
  kind: CategoryKind;
  icon: string;
  color: string;
  parentId?: string | null;
}

export interface CreateBudgetInput {
  name: string;
  categoryIds: string[];
  amountMinor: number;
  currencyCode: string;
  period: BudgetPeriod;
  startDate?: string | null;
  endDate?: string | null;
  rolloverEnabled?: boolean;
  alertThresholdPct?: number;
}

export interface CreateSavingsGoalInput {
  name: string;
  targetAmountMinor: number;
  currentAmountMinor?: number;
  currencyCode: string;
  targetDate?: string | null;
  linkedAccountId?: string | null;
  icon?: string;
  color?: string;
}

export interface CreateVehicleInput {
  name: string;
  make: string;
  model: string;
  year?: number | null;
  currentOdometerKm: number;
  purchasePriceMinor?: number | null;
  currencyCode: string;
  mileageUnit?: 'km' | 'mi';
  nextServiceOdometerKm?: number | null;
  nextServiceDate?: string | null;
  nextInsuranceDate?: string | null;
}

export interface CreateRecurringRuleInput {
  title: string;
  type: 'expense' | 'income' | 'transfer';
  amountMinor: number;
  currencyCode: string;
  categoryId?: string | null;
  accountId: string;
  toAccountId?: string | null;
  frequency: RecurrenceFrequency;
  customIntervalDays?: number | null;
  startDate: string;
  endDate?: string | null;
  reminderDaysBefore?: number;
  isSubscription?: boolean;
  notes?: string | null;
}

export interface SplitParticipantInput {
  personId: string;
  amountMinor: number;
  note?: string | null;
}

export interface CreateStandaloneIouInput {
  personId: string;
  direction: IouDirection;
  amountMinor: number;
  currencyCode: string;
  /** Optional wallet to debit (owed_to_me / lent cash) or credit (i_owe / borrowed cash) */
  accountId?: string | null;
  occurredAt?: string;
  note?: string | null;
}

export interface SettleIouInput {
  iouItemId: string;
  /** Amount paid/received in minor units of paymentCurrencyCode */
  amountMinor: number;
  paymentCurrencyCode: string;
  /** Optional wallet receiving repayment (owed_to_me) or paying back (i_owe) */
  accountId?: string | null;
  /** Explicit exchange rate from paymentCurrencyCode -> iouItem.currencyCode when cross-currency */
  exchangeRate?: number | null;
  /** Explicit amount applied to IOU remaining balance (in IOU currency minor units) */
  appliedToIouMinor?: number | null;
  occurredAt?: string;
  note?: string | null;
}

export interface UndoToastState {
  kind?:
    | 'transaction'
    | 'transaction-bulk'
    | 'account-delete'
    | 'account-archive'
    | 'vehicle-delete'
    | 'goal-delete'
    | 'recurring-confirm'
    | 'info';
  transactionId?: string;
  transactionIds?: string[];
  accountId?: string;
  vehicleId?: string;
  goalId?: string;
  recurringId?: string;
  recurringDueDate?: string;
  occurrenceId?: string;
  previousNextDueDate?: string;
  previousArchived?: boolean;
  message: string;
  expiresAt: number;
}

export interface SyncStatusState {
  isConfigured: boolean;
  isSyncing: boolean;
  pendingCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
  userEmail: string | null;
}

export interface FinanceStoreState {
  isHydrated: boolean;
  isLoading: boolean;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  savingsGoals: SavingsGoal[];
  goalContributions: GoalContribution[];
  vehicles: Vehicle[];
  recurringRules: RecurringRule[];
  recurringOccurrences: RecurringOccurrence[];
  exchangeRates: ExchangeRate[];
  monthlyReports: MonthlyReport[];
  iouPeople: IouPerson[];
  iouItems: IouItem[];
  iouSettlements: IouSettlement[];
  previewPopupMonthYear: string | null;
  settings: AppSettings;
  undoToast: UndoToastState | null;
  syncStatus: SyncStatusState;

  // Lifecycle
  hydrate: () => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  completeOnboarding: (params: {
    baseCurrency: string;
    appearanceMode: AppSettings['appearanceMode'];
    accentPreset?: AppSettings['accentPreset'];
    heroCardStyle?: AppSettings['heroCardStyle'];
    hideBalances?: boolean;
    cloudSyncEnabled?: boolean;
    appLockEnabled?: boolean;
    biometricsEnabled?: boolean;
    acceptedTermsVersion?: string;
    acceptedTermsAt?: string;
    initialAccount?: CreateAccountInput | null;
    initialRates?: { fromCurrency: string; toCurrency: string; rate: number }[];
  }) => Promise<void>;
  wipeAllData: () => Promise<void>;
  resetCloudAndLocalData: () => Promise<{ ok: boolean; error?: string }>;
  deleteAccountPermanently: () => Promise<{ ok: boolean; error?: string }>;
  signOutAccount: (options?: { keepOfflineCopy?: boolean }) => Promise<{ ok: boolean; error?: string }>;
  prepareForAccountSignIn: (params: {
    userId: string;
    userEmail?: string | null;
    wasSignedOut: boolean;
    enableCloudSync: boolean;
    preserveOnboarding?: boolean;
    forceWipeLocal?: boolean;
  }) => Promise<{ wiped: boolean; reason: string }>;
  reloadFromStorage: () => Promise<void>;

  // Accounts
  addAccount: (input: CreateAccountInput) => Promise<Account>;
  updateAccount: (id: string, patch: Partial<Account>) => Promise<void>;
  reorderAccounts: (orderedIds: readonly string[]) => Promise<void>;
  archiveAccount: (id: string, archived: boolean) => Promise<void>;
  deleteAccount: (id: string) => Promise<void>;
  reconcileAccountBalance: (accountId: string, targetBalanceMinor: number, note?: string) => Promise<Transaction | null>;

  // Transactions
  addTransaction: (input: CreateTransactionInput) => Promise<Transaction>;
  addTransactionWithSplits: (
    input: CreateTransactionInput,
    splits: readonly SplitParticipantInput[],
  ) => Promise<{ transaction: Transaction; iouItems: IouItem[] }>;
  updateTransaction: (id: string, patch: Partial<CreateTransactionInput>) => Promise<Transaction>;
  deleteTransaction: (id: string) => Promise<void>;
  deleteTransactionsBulk: (ids: string[]) => Promise<void>;
  restoreTransaction: (id: string) => Promise<void>;
  restoreAccount: (id: string) => Promise<void>;
  duplicateTransaction: (id: string) => Promise<Transaction>;
  showToast: (message: string, durationMs?: number) => void;
  dismissUndoToast: () => void;

  // Categories
  addCategory: (input: CreateCategoryInput) => Promise<Category>;
  updateCategory: (id: string, patch: Partial<Category>) => Promise<void>;
  archiveCategory: (id: string, archived: boolean) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;

  // Exchange rates
  setExchangeRate: (fromCurrency: string, toCurrency: string, rate: number, source?: 'manual' | 'online') => Promise<ExchangeRate>;
  deleteExchangeRate: (id: string) => Promise<void>;

  // Budgets
  addBudget: (input: CreateBudgetInput) => Promise<Budget>;
  updateBudget: (id: string, patch: Partial<Budget>) => Promise<void>;
  deleteBudget: (id: string) => Promise<void>;

  // Savings Goals
  addSavingsGoal: (input: CreateSavingsGoalInput) => Promise<SavingsGoal>;
  updateSavingsGoal: (id: string, patch: Partial<SavingsGoal>) => Promise<void>;
  deleteSavingsGoal: (id: string) => Promise<void>;
  restoreSavingsGoal: (id: string) => Promise<void>;
  recordGoalContribution: (params: {
    goalId: string;
    amountMinor: number; // positive contribute, negative withdraw
    accountId?: string | null;
    note?: string | null;
  }) => Promise<GoalContribution>;

  // Vehicles
  addVehicle: (input: CreateVehicleInput) => Promise<Vehicle>;
  updateVehicle: (id: string, patch: Partial<Vehicle>) => Promise<void>;
  archiveVehicle: (id: string, archived: boolean) => Promise<void>;
  deleteVehicle: (id: string) => Promise<void>;
  restoreVehicle: (id: string) => Promise<void>;

  // Recurring
  addRecurringRule: (input: CreateRecurringRuleInput) => Promise<RecurringRule>;
  updateRecurringRule: (id: string, patch: Partial<RecurringRule>) => Promise<void>;

  // Splits & IOUs
  addIouPerson: (name: string, notes?: string | null, avatarColor?: string) => Promise<IouPerson>;
  updateIouPerson: (id: string, patch: Partial<Pick<IouPerson, 'name' | 'notes' | 'avatarColor' | 'isArchived'>>) => Promise<void>;
  deleteIouPerson: (id: string, options?: { force?: boolean }) => Promise<void>;
  addStandaloneIou: (input: CreateStandaloneIouInput) => Promise<{ item: IouItem; transaction: Transaction | null }>;
  settleIouItem: (input: SettleIouInput) => Promise<{ item: IouItem; settlement: IouSettlement; transaction: Transaction | null }>;
  offsetPersonIous: (personId: string, currencyCode: string, note?: string | null) => Promise<{ offsetMinor: number; updatedItems: IouItem[] }>;
  writeOffIouItem: (iouItemId: string, note?: string | null) => Promise<IouItem>;
  deleteIouItem: (iouItemId: string) => Promise<void>;
  deleteRecurringRule: (id: string) => Promise<void>;
  confirmRecurringOccurrence: (ruleId: string, dueDate: string, overrideAmountMinor?: number) => Promise<Transaction>;
  markRecurringOccurrencePaidByTransaction: (
    ruleId: string,
    dueDate: string,
    transactionId: string,
  ) => Promise<void>;
  undoRecurringConfirmation: (params: {
    ruleId: string;
    dueDate: string;
    occurrenceId?: string;
    previousNextDueDate: string;
    transactionId: string;
  }) => Promise<void>;
  skipRecurringOccurrence: (ruleId: string, dueDate: string) => Promise<void>;
  rescheduleRecurringOccurrence: (ruleId: string, dueDate: string, newDueDate: string) => Promise<void>;

  // Monthly Reports
  syncMonthlyReports: (affectedMonthYears?: string[], now?: Date) => Promise<MonthlyReport[]>;
  markMonthlyReportSeen: (monthYear: string) => Promise<void>;
  triggerPreviewMonthlyReportPopup: (monthYear: string | null) => void;

  // Sync
  triggerSync: (options?: {
    fullPull?: boolean;
    guestConflictResolution?: 'merge' | 'use_cloud';
  }) => Promise<void>;
}
