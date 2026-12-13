import type {
  Account,
  Budget,
  Category,
  ExchangeRate,
  GoalContribution,
  RecurringOccurrence,
  RecurringRule,
  SavingsGoal,
  SyncEntityType,
  SyncOutboxItem,
  Transaction,
  Vehicle,
} from '@/types/domain';
import { getDatabase, type DatabaseRepository, type DatabaseSnapshot } from '@/db/database';
import { generateId } from '@/utils/id';
import { getSupabaseClient, getSupabaseUser, isSupabaseConfigured } from './supabaseClient';

declare const require: ((id: string) => unknown) | undefined;

export interface SyncCycleResult {
  ok: boolean;
  skipped: boolean;
  isConfigured: boolean;
  pushed: number;
  pulled: number;
  pendingCount: number;
  syncedAt: string | null;
  userEmail: string | null;
  error: string | null;
}

export function createOutboxItem(
  entityType: SyncEntityType,
  entityId: string,
  operation: 'upsert' | 'delete',
  payload: unknown,
  nowIso = new Date().toISOString(),
): SyncOutboxItem {
  return {
    id: generateId(),
    entityType,
    entityId,
    operation,
    payloadJson: JSON.stringify(payload),
    createdAt: nowIso,
    retryCount: 0,
    lastError: null,
  };
}

/**
 * Deterministic version + updatedAt conflict resolution with tombstone protection.
 * Returns 'remote' if remote record wins, or 'local' if local record should be preserved.
 */
export function resolveSyncConflict<
  T extends { version?: number; updatedAt?: string; deletedAt?: string | null },
>(local: T, remote: T): 'local' | 'remote' {
  const localVer = local.version ?? 0;
  const remoteVer = remote.version ?? 0;
  if (remoteVer !== localVer) {
    return remoteVer > localVer ? 'remote' : 'local';
  }
  const localUpdated = local.updatedAt ?? '';
  const remoteUpdated = remote.updatedAt ?? '';
  if (remoteUpdated !== localUpdated) {
    return remoteUpdated > localUpdated ? 'remote' : 'local';
  }
  // Tie-breaker: preserve deletion tombstone so soft deletes are never resurrected
  if (remote.deletedAt != null && local.deletedAt == null) return 'remote';
  return 'local';
}

// ============================================================================
// Domain <-> Supabase Postgres Snake-Case Row Mappers
// ============================================================================

function toRemoteRow(
  entityType: SyncEntityType,
  userId: string,
  payload: Record<string, unknown>,
): Record<string, unknown> {
  switch (entityType) {
    case 'accounts': {
      const a = payload as unknown as Account;
      return {
        id: a.id,
        user_id: userId,
        name: a.name,
        type: a.type,
        currency_code: a.currencyCode,
        opening_balance_minor: a.openingBalanceMinor,
        current_balance_minor: a.currentBalanceMinor,
        credit_limit_minor: a.creditLimitMinor,
        icon: a.icon,
        card_style: a.cardStyle,
        include_in_net_worth: a.includeInNetWorth,
        is_archived: a.isArchived,
        sort_order: a.sortOrder,
        notes: a.notes,
        created_at: a.createdAt,
        updated_at: a.updatedAt,
        version: a.version,
        deleted_at: a.deletedAt,
      };
    }
    case 'categories': {
      const c = payload as unknown as Category;
      return {
        id: c.id,
        user_id: userId,
        name: c.name,
        kind: c.kind,
        icon: c.icon,
        color: c.color,
        parent_id: c.parentId,
        sort_order: c.sortOrder,
        is_system: c.isSystem,
        is_archived: c.isArchived,
        created_at: c.createdAt,
        updated_at: c.updatedAt,
        version: c.version,
        deleted_at: c.deletedAt,
      };
    }
    case 'transactions': {
      const t = payload as unknown as Transaction;
      return {
        id: t.id,
        user_id: userId,
        type: t.type,
        amount_minor: t.amountMinor,
        adjustment_sign: t.adjustmentSign,
        currency_code: t.currencyCode,
        base_currency_code: t.baseCurrencyCode,
        exchange_rate: t.exchangeRate,
        converted_base_amount_minor: t.convertedBaseAmountMinor,
        account_id: t.accountId,
        to_account_id: t.toAccountId,
        to_amount_minor: t.toAmountMinor,
        to_currency_code: t.toCurrencyCode,
        category_id: t.categoryId,
        subcategory_id: t.subcategoryId,
        merchant: t.merchant,
        notes: t.notes,
        tags_json: t.tags,
        occurred_at: t.occurredAt,
        recurring_id: t.recurringId,
        recurring_occurrence_date: t.recurringOccurrenceDate,
        savings_goal_id: t.savingsGoalId,
        vehicle_id: t.vehicleId,
        vehicle_expense_kind: t.vehicleExpenseKind,
        fuel_liters: t.fuelLiters,
        fuel_price_per_liter_minor: t.fuelPricePerLiterMinor,
        odometer_km: t.odometerKm,
        is_full_tank: t.isFullTank,
        is_excluded_from_reports: t.isExcludedFromReports,
        created_at: t.createdAt,
        updated_at: t.updatedAt,
        version: t.version,
        deleted_at: t.deletedAt,
      };
    }
    case 'budgets': {
      const b = payload as unknown as Budget;
      return {
        id: b.id,
        user_id: userId,
        name: b.name,
        category_id: b.categoryId,
        amount_minor: b.amountMinor,
        currency_code: b.currencyCode,
        period: b.period,
        start_date: b.startDate,
        end_date: b.endDate,
        rollover_enabled: b.rolloverEnabled,
        alert_threshold_pct: b.alertThresholdPct,
        is_active: b.isActive,
        created_at: b.createdAt,
        updated_at: b.updatedAt,
        version: b.version,
        deleted_at: b.deletedAt,
      };
    }
    case 'savings_goals': {
      const g = payload as unknown as SavingsGoal;
      return {
        id: g.id,
        user_id: userId,
        name: g.name,
        target_amount_minor: g.targetAmountMinor,
        current_amount_minor: g.currentAmountMinor,
        currency_code: g.currencyCode,
        target_date: g.targetDate,
        linked_account_id: g.linkedAccountId,
        icon: g.icon,
        color: g.color,
        is_completed: g.isCompleted,
        is_archived: g.isArchived,
        created_at: g.createdAt,
        updated_at: g.updatedAt,
        version: g.version,
        deleted_at: g.deletedAt,
      };
    }
    case 'goal_contributions': {
      const gc = payload as unknown as GoalContribution;
      return {
        id: gc.id,
        user_id: userId,
        goal_id: gc.goalId,
        amount_minor: gc.amountMinor,
        currency_code: gc.currencyCode,
        account_id: gc.accountId,
        note: gc.note,
        occurred_at: gc.occurredAt,
        created_at: gc.createdAt,
        updated_at: gc.updatedAt,
        version: gc.version,
        deleted_at: gc.deletedAt,
      };
    }
    case 'vehicles': {
      const v = payload as unknown as Vehicle;
      return {
        id: v.id,
        user_id: userId,
        name: v.name,
        make: v.make,
        model: v.model,
        year: v.year,
        current_odometer_km: v.currentOdometerKm,
        purchase_price_minor: v.purchasePriceMinor,
        currency_code: v.currencyCode,
        mileage_unit: v.mileageUnit,
        next_service_odometer_km: v.nextServiceOdometerKm,
        next_service_date: v.nextServiceDate,
        next_insurance_date: v.nextInsuranceDate,
        is_archived: v.isArchived,
        created_at: v.createdAt,
        updated_at: v.updatedAt,
        version: v.version,
        deleted_at: v.deletedAt,
      };
    }
    case 'recurring_rules': {
      const r = payload as unknown as RecurringRule;
      return {
        id: r.id,
        user_id: userId,
        title: r.title,
        type: r.type,
        amount_minor: r.amountMinor,
        currency_code: r.currencyCode,
        category_id: r.categoryId,
        account_id: r.accountId,
        to_account_id: r.toAccountId,
        frequency: r.frequency,
        custom_interval_days: r.customIntervalDays,
        start_date: r.startDate,
        end_date: r.endDate,
        next_due_date: r.nextDueDate,
        reminder_days_before: r.reminderDaysBefore,
        is_paused: r.isPaused,
        is_subscription: r.isSubscription,
        notes: r.notes,
        created_at: r.createdAt,
        updated_at: r.updatedAt,
        version: r.version,
        deleted_at: r.deletedAt,
      };
    }
    case 'recurring_occurrences': {
      const o = payload as unknown as RecurringOccurrence;
      return {
        id: o.id,
        user_id: userId,
        recurring_id: o.recurringId,
        due_date: o.dueDate,
        status: o.status,
        rescheduled_to: o.rescheduledTo,
        transaction_id: o.transactionId,
        created_at: o.createdAt,
      };
    }
    case 'exchange_rates': {
      const er = payload as unknown as ExchangeRate;
      return {
        id: er.id,
        user_id: userId,
        from_currency: er.fromCurrency,
        to_currency: er.toCurrency,
        rate: er.rate,
        rate_date: er.rateDate,
        source: er.source,
        updated_at: er.updatedAt,
      };
    }
  }
}

function mapRemoteSnapshot(rows: Record<SyncEntityType, Record<string, unknown>[]>): Partial<DatabaseSnapshot> {
  return {
    categories: (rows.categories ?? []).map((r) => ({
      id: String(r.id),
      name: String(r.name),
      kind: r.kind as Category['kind'],
      icon: String(r.icon),
      color: String(r.color),
      parentId: (r.parent_id as string | null) ?? null,
      sortOrder: Number(r.sort_order ?? 0),
      isSystem: Boolean(r.is_system),
      isArchived: Boolean(r.is_archived),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
      version: Number(r.version ?? 1),
      deletedAt: (r.deleted_at as string | null) ?? null,
    })),
    accounts: (rows.accounts ?? []).map((r) => ({
      id: String(r.id),
      name: String(r.name),
      type: r.type as Account['type'],
      currencyCode: String(r.currency_code),
      openingBalanceMinor: Number(r.opening_balance_minor ?? 0),
      currentBalanceMinor: Number(r.current_balance_minor ?? 0),
      creditLimitMinor: r.credit_limit_minor != null ? Number(r.credit_limit_minor) : null,
      icon: String(r.icon),
      cardStyle: r.card_style as Account['cardStyle'],
      includeInNetWorth: Boolean(r.include_in_net_worth),
      isArchived: Boolean(r.is_archived),
      sortOrder: Number(r.sort_order ?? 0),
      notes: (r.notes as string | null) ?? null,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
      version: Number(r.version ?? 1),
      deletedAt: (r.deleted_at as string | null) ?? null,
    })),
    vehicles: (rows.vehicles ?? []).map((r) => ({
      id: String(r.id),
      name: String(r.name),
      make: String(r.make),
      model: String(r.model),
      year: r.year != null ? Number(r.year) : null,
      currentOdometerKm: Number(r.current_odometer_km ?? 0),
      purchasePriceMinor: r.purchase_price_minor != null ? Number(r.purchase_price_minor) : null,
      currencyCode: String(r.currency_code),
      mileageUnit: (r.mileage_unit as 'km' | 'mi') ?? 'km',
      nextServiceOdometerKm:
        r.next_service_odometer_km != null ? Number(r.next_service_odometer_km) : null,
      nextServiceDate: (r.next_service_date as string | null) ?? null,
      nextInsuranceDate: (r.next_insurance_date as string | null) ?? null,
      isArchived: Boolean(r.is_archived),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
      version: Number(r.version ?? 1),
      deletedAt: (r.deleted_at as string | null) ?? null,
    })),
    savingsGoals: (rows.savings_goals ?? []).map((r) => ({
      id: String(r.id),
      name: String(r.name),
      targetAmountMinor: Number(r.target_amount_minor ?? 0),
      currentAmountMinor: Number(r.current_amount_minor ?? 0),
      currencyCode: String(r.currency_code),
      targetDate: (r.target_date as string | null) ?? null,
      linkedAccountId: (r.linked_account_id as string | null) ?? null,
      icon: String(r.icon),
      color: String(r.color),
      isCompleted: Boolean(r.is_completed),
      isArchived: Boolean(r.is_archived),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
      version: Number(r.version ?? 1),
      deletedAt: (r.deleted_at as string | null) ?? null,
    })),
    goalContributions: (rows.goal_contributions ?? []).map((r) => ({
      id: String(r.id),
      goalId: String(r.goal_id),
      amountMinor: Number(r.amount_minor ?? 0),
      currencyCode: String(r.currency_code),
      accountId: (r.account_id as string | null) ?? null,
      note: (r.note as string | null) ?? null,
      occurredAt: String(r.occurred_at),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
      version: Number(r.version ?? 1),
      deletedAt: (r.deleted_at as string | null) ?? null,
    })),
    recurringRules: (rows.recurring_rules ?? []).map((r) => ({
      id: String(r.id),
      title: String(r.title),
      type: r.type as RecurringRule['type'],
      amountMinor: Number(r.amount_minor ?? 0),
      currencyCode: String(r.currency_code),
      categoryId: (r.category_id as string | null) ?? null,
      accountId: String(r.account_id),
      toAccountId: (r.to_account_id as string | null) ?? null,
      frequency: r.frequency as RecurringRule['frequency'],
      customIntervalDays: r.custom_interval_days != null ? Number(r.custom_interval_days) : null,
      startDate: String(r.start_date),
      endDate: (r.end_date as string | null) ?? null,
      nextDueDate: String(r.next_due_date),
      reminderDaysBefore: Number(r.reminder_days_before ?? 1),
      isPaused: Boolean(r.is_paused),
      isSubscription: Boolean(r.is_subscription),
      notes: (r.notes as string | null) ?? null,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
      version: Number(r.version ?? 1),
      deletedAt: (r.deleted_at as string | null) ?? null,
    })),
    recurringOccurrences: (rows.recurring_occurrences ?? []).map((r) => ({
      id: String(r.id),
      recurringId: String(r.recurring_id),
      dueDate: String(r.due_date),
      status: r.status as RecurringOccurrence['status'],
      rescheduledTo: (r.rescheduled_to as string | null) ?? null,
      transactionId: (r.transaction_id as string | null) ?? null,
      createdAt: String(r.created_at),
    })),
    budgets: (rows.budgets ?? []).map((r) => ({
      id: String(r.id),
      name: String(r.name),
      categoryId: (r.category_id as string | null) ?? null,
      amountMinor: Number(r.amount_minor ?? 0),
      currencyCode: String(r.currency_code),
      period: r.period as Budget['period'],
      startDate: (r.start_date as string | null) ?? null,
      endDate: (r.end_date as string | null) ?? null,
      rolloverEnabled: Boolean(r.rollover_enabled),
      alertThresholdPct: Number(r.alert_threshold_pct ?? 80),
      isActive: Boolean(r.is_active),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
      version: Number(r.version ?? 1),
      deletedAt: (r.deleted_at as string | null) ?? null,
    })),
    exchangeRates: (rows.exchange_rates ?? []).map((r) => ({
      id: String(r.id),
      fromCurrency: String(r.from_currency),
      toCurrency: String(r.to_currency),
      rate: Number(r.rate),
      rateDate: String(r.rate_date),
      source: r.source as ExchangeRate['source'],
      updatedAt: String(r.updated_at),
    })),
    transactions: (rows.transactions ?? []).map((r) => ({
      id: String(r.id),
      type: r.type as Transaction['type'],
      amountMinor: Number(r.amount_minor ?? 0),
      adjustmentSign:
        r.adjustment_sign === 1 ? 1 : r.adjustment_sign === -1 ? -1 : null,
      currencyCode: String(r.currency_code),
      baseCurrencyCode: String(r.base_currency_code),
      exchangeRate: r.exchange_rate != null ? Number(r.exchange_rate) : null,
      convertedBaseAmountMinor:
        r.converted_base_amount_minor != null ? Number(r.converted_base_amount_minor) : null,
      accountId: String(r.account_id),
      toAccountId: (r.to_account_id as string | null) ?? null,
      toAmountMinor: r.to_amount_minor != null ? Number(r.to_amount_minor) : null,
      toCurrencyCode: (r.to_currency_code as string | null) ?? null,
      categoryId: (r.category_id as string | null) ?? null,
      subcategoryId: (r.subcategory_id as string | null) ?? null,
      merchant: String(r.merchant),
      notes: (r.notes as string | null) ?? null,
      tags: Array.isArray(r.tags_json) ? r.tags_json.map(String) : [],
      occurredAt: String(r.occurred_at),
      recurringId: (r.recurring_id as string | null) ?? null,
      recurringOccurrenceDate: (r.recurring_occurrence_date as string | null) ?? null,
      savingsGoalId: (r.savings_goal_id as string | null) ?? null,
      vehicleId: (r.vehicle_id as string | null) ?? null,
      vehicleExpenseKind: (r.vehicle_expense_kind as Transaction['vehicleExpenseKind']) ?? null,
      fuelLiters: r.fuel_liters != null ? Number(r.fuel_liters) : null,
      fuelPricePerLiterMinor:
        r.fuel_price_per_liter_minor != null ? Number(r.fuel_price_per_liter_minor) : null,
      odometerKm: r.odometer_km != null ? Number(r.odometer_km) : null,
      isFullTank: r.is_full_tank != null ? Boolean(r.is_full_tank) : null,
      isExcludedFromReports: Boolean(r.is_excluded_from_reports),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
      version: Number(r.version ?? 1),
      deletedAt: (r.deleted_at as string | null) ?? null,
    })),
  };
}

const SYNC_TABLE_ORDER: readonly SyncEntityType[] = [
  'categories',
  'accounts',
  'exchange_rates',
  'vehicles',
  'savings_goals',
  'recurring_rules',
  'transactions',
  'budgets',
  'goal_contributions',
  'recurring_occurrences',
];

const INCREMENTAL_PULL_OVERLAP_MS = 5 * 60 * 1000;

function computePullSince(lastSyncedAt: string): string {
  const parsed = Date.parse(lastSyncedAt);
  if (!Number.isFinite(parsed)) return lastSyncedAt;
  return new Date(Math.max(0, parsed - INCREMENTAL_PULL_OVERLAP_MS)).toISOString();
}

function orderCategoriesParentFirst<T extends { parentId?: string | null }>(items: readonly T[]): T[] {
  const roots: T[] = [];
  const children: T[] = [];
  for (const item of items) {
    if (item.parentId) {
      children.push(item);
    } else {
      roots.push(item);
    }
  }
  return [...roots, ...children];
}

export async function runSyncCycle(params: {
  db?: DatabaseRepository;
  lastSyncedAt: string | null;
  ownerId?: string;
  bindOwner?: (userId: string) => Promise<void>;
  fullPull?: boolean;
}): Promise<SyncCycleResult> {
  // Keep edits made during a multi-table pull eligible for the next cycle.
  const startedAt = new Date().toISOString();
  const db = params.db ?? getDatabase();
  const outbox = await db.getOutboxItems();

  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      skipped: true,
      isConfigured: false,
      pushed: 0,
      pulled: 0,
      pendingCount: outbox.length,
      syncedAt: params.lastSyncedAt,
      userEmail: null,
      error: null,
    };
  }

  const client = getSupabaseClient();
  const user = await getSupabaseUser();
  if (!client || !user) {
    return {
      ok: false,
      skipped: true,
      isConfigured: true,
      pushed: 0,
      pulled: 0,
      pendingCount: outbox.length,
      syncedAt: params.lastSyncedAt,
      userEmail: null,
      error: 'Sign in to your sync account to synchronize.',
    };
  }

  const stopped = (error: string): SyncCycleResult => ({
    ok: false, skipped: true, isConfigured: true, pushed: 0, pulled: 0,
    pendingCount: outbox.length, syncedAt: params.lastSyncedAt, userEmail: user.email, error,
  });
  if (params.ownerId && params.ownerId !== user.id) {
    return stopped('This ledger belongs to another account. Sign in to the original account to sync.');
  }

  // Data entered before sync was enabled (or imported from a backup) has no outbox record.
  // Seed missing rows in dependency order, leaving existing cloud copies untouched.
  // On explicit full sync, also seed soft-deletable tables so any previously un-uploaded local rows reach the cloud.
  const isInitialSeed = !params.lastSyncedAt || !params.ownerId;
  if (isInitialSeed || params.fullPull) {
    try {
      const local = await db.loadFullSnapshot();
      if (!params.ownerId) await params.bindOwner?.(user.id);
      const tables: Record<SyncEntityType, readonly { id: string }[]> = {
        accounts: local.accounts,
        categories: orderCategoriesParentFirst(local.categories),
        vehicles: local.vehicles,
        transactions: local.transactions,
        budgets: local.budgets,
        exchange_rates: isInitialSeed ? local.exchangeRates : [],
        savings_goals: local.savingsGoals,
        goal_contributions: local.goalContributions,
        recurring_rules: local.recurringRules,
        recurring_occurrences: local.recurringOccurrences,
      };
      for (const table of SYNC_TABLE_ORDER) {
        const rows = tables[table];
        for (let i = 0; i < rows.length; i += 250) {
          const batch = rows.slice(i, i + 250).map(item => toRemoteRow(table, user.id, { ...item }));
          const { error } = await client.from(table).upsert(batch, {
            onConflict: 'user_id,id', ignoreDuplicates: true,
          });
          if (error) return stopped(table + ': ' + error.message);
        }
      }
    } catch (error) {
      return stopped(error instanceof Error ? error.message : 'Could not start sync.');
    }
  }

  let pushed = 0;
  let pulled = 0;
  const succeededOutboxIds: string[] = [];

  // Deduplicate outbox per (entityType, entityId), keeping the latest item while preserving older IDs for cleanup
  const latestByKey = new Map<string, { item: SyncOutboxItem; coveredIds: string[] }>();
  for (const item of outbox) {
    const key = `${item.entityType}::${item.entityId}`;
    const prev = latestByKey.get(key);
    if (prev) {
      prev.coveredIds.push(item.id);
      prev.item = item;
    } else {
      latestByKey.set(key, { item, coveredIds: [item.id] });
    }
  }

  // Push in parent-first dependency order
  for (const table of SYNC_TABLE_ORDER) {
    let entries = Array.from(latestByKey.values()).filter((e) => e.item.entityType === table);
    if (table === 'categories' && entries.length > 1) {
      const roots: typeof entries = [];
      const children: typeof entries = [];
      for (const entry of entries) {
        try {
          const parsed = JSON.parse(entry.item.payloadJson) as { parentId?: string | null };
          if (parsed.parentId) children.push(entry);
          else roots.push(entry);
        } catch {
          roots.push(entry);
        }
      }
      entries = [...roots, ...children];
    }
    for (const entry of entries) {
      const { item, coveredIds } = entry;
      try {
        if (item.operation === 'delete' && table === 'exchange_rates') {
          const { error } = await client
            .from(table)
            .delete()
            .eq('id', item.entityId)
            .eq('user_id', user.id);
          if (error) throw new Error(error.message);
        } else {
          const payload = JSON.parse(item.payloadJson) as Record<string, unknown>;
          const row = toRemoteRow(table, user.id, payload);
          const { error } = await client.from(table).upsert(row, { onConflict: 'user_id,id' });
          if (error) throw new Error(error.message);
        }
        pushed += 1;
        succeededOutboxIds.push(...coveredIds);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Sync push failed';
        await db.markOutboxError(item.id, message);
      }
    }
  }

  if (succeededOutboxIds.length > 0) {
    await db.removeOutboxItems(succeededOutboxIds);
  }

  // Incremental pull from Supabase
  const remoteRows: Record<SyncEntityType, Record<string, unknown>[]> = {
    accounts: [],
    categories: [],
    transactions: [],
    budgets: [],
    savings_goals: [],
    goal_contributions: [],
    vehicles: [],
    recurring_rules: [],
    recurring_occurrences: [],
    exchange_rates: [],
  };

  try {
    for (const table of SYNC_TABLE_ORDER) {
      const tsColumn = table === 'recurring_occurrences' ? 'created_at' : 'updated_at';
      let query = client.from(table).select('*').eq('user_id', user.id).order('id');
      if (params.lastSyncedAt && !params.fullPull) {
        query = query.gte(tsColumn, computePullSince(params.lastSyncedAt));
      }
      const pageSize = 500;
      for (let start = 0; ; start += pageSize) {
        const { data, error } = await query.range(start, start + pageSize - 1);
        if (error) throw new Error(table + ': ' + error.message);
        if (!data?.length) break;
        remoteRows[table].push(...data);
        pulled += data.length;
        if (data.length < pageSize) break;
      }
    }

    if (pulled > 0) {
      const partial = mapRemoteSnapshot(remoteRows);
      const localFull = await db.loadFullSnapshot();
      const incomingSnapshot: DatabaseSnapshot = {
        settings: localFull.settings,
        accounts: partial.accounts ?? [],
        categories: partial.categories ?? [],
        transactions: partial.transactions ?? [],
        budgets: partial.budgets ?? [],
        savingsGoals: partial.savingsGoals ?? [],
        goalContributions: partial.goalContributions ?? [],
        vehicles: partial.vehicles ?? [],
        recurringRules: partial.recurringRules ?? [],
        recurringOccurrences: partial.recurringOccurrences ?? [],
        exchangeRates: partial.exchangeRates ?? [],
        syncOutbox: [],
        monthlyReports: [],
      };
      await db.mergeAllData(incomingSnapshot);
    }

    const remainingOutbox = await db.getOutboxItems();
    const syncedAt = remainingOutbox.length ? params.lastSyncedAt : startedAt;
    return {
      ok: remainingOutbox.length === 0,
      skipped: false,
      isConfigured: true,
      pushed,
      pulled,
      pendingCount: remainingOutbox.length,
      syncedAt,
      userEmail: user.email,
      error:
        remainingOutbox.length > 0
          ? `${remainingOutbox.length} item(s) pending retry.`
          : null,
    };
  } catch (err) {
    const remainingOutbox = await db.getOutboxItems();
    return {
      ok: false,
      skipped: false,
      isConfigured: true,
      pushed,
      pulled,
      pendingCount: remainingOutbox.length,
      syncedAt: params.lastSyncedAt,
      userEmail: user.email,
      error: err instanceof Error ? err.message : 'Sync pull failed.',
    };
  }
}

/**
 * Listens for connectivity restoration on iOS/Android (via NetInfo) and Web (via window online event).
 * Returns an unsubscribe callback.
 */
export function subscribeToNetworkReconnect(onReconnect: () => void): () => void {
  if (typeof navigator !== 'undefined' && navigator.product === 'ReactNative' && typeof require === 'function') {
    try {
      const mod = require('@react-native-community/netinfo') as {
        default: typeof import('@react-native-community/netinfo').default;
      };
      const NetInfo = mod.default;
      let wasConnected = true;
      const unsubscribe = NetInfo.addEventListener((state) => {
        const isNowConnected = Boolean(state.isConnected && state.isInternetReachable !== false);
        if (!wasConnected && isNowConnected) {
          onReconnect();
        }
        wasConnected = isNowConnected;
      });
      return unsubscribe;
    } catch {
      return () => {};
    }
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    const handler = () => onReconnect();
    window.addEventListener('online', handler);
    return () => window.removeEventListener('online', handler);
  }

  return () => {};
}
