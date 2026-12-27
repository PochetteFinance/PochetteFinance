import type {
  Account,
  Budget,
  Category,
  ExchangeRate,
  GoalContribution,
  IouItem,
  IouPerson,
  IouSettlement,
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
import {
  getSupabaseClient,
  getSupabaseEnvConfig,
  getSupabaseUser,
  isSupabaseConfigured,
} from './supabaseClient';

declare const require: ((id: string) => unknown) | undefined;

export interface RemoteSyncState {
  ledgerEpoch: number;
  resetAt: string | null;
  baseCurrency: string | null;
  settingsUpdatedAt: string | null;
}

export interface SyncCycleResult {
  ok: boolean;
  skipped: boolean;
  isConfigured: boolean;
  pushed: number;
  pulled: number;
  removed: number;
  pendingCount: number;
  syncedAt: string | null;
  syncEpoch: number | null;
  remoteBaseCurrency: string | null;
  remoteResetDetected: boolean;
  remoteLedgerEmpty: boolean;
  userEmail: string | null;
  error: string | null;
}

export interface CloudResetResult {
  ok: boolean;
  ledgerEpoch: number | null;
  resetAt: string | null;
  usedFallback?: boolean;
  error?: string;
}

export interface DeleteAccountResult {
  ok: boolean;
  error?: string;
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
  options?: { omitExchangeRateDeletedAt?: boolean },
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
      const categoryIds = Array.isArray(b.categoryIds) ? Array.from(new Set(b.categoryIds)) : [];
      return {
        id: b.id,
        user_id: userId,
        name: b.name,
        category_id: categoryIds.length === 1 ? categoryIds[0] : null,
        category_ids: categoryIds,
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
    case 'iou_people': {
      const p = payload as unknown as IouPerson;
      return {
        id: p.id,
        user_id: userId,
        name: p.name,
        avatar_color: p.avatarColor,
        notes: p.notes,
        is_archived: p.isArchived,
        created_at: p.createdAt,
        updated_at: p.updatedAt,
        version: p.version,
        deleted_at: p.deletedAt,
      };
    }
    case 'iou_items': {
      const i = payload as unknown as IouItem;
      return {
        id: i.id,
        user_id: userId,
        person_id: i.personId,
        direction: i.direction,
        source_transaction_id: i.sourceTransactionId,
        original_amount_minor: i.originalAmountMinor,
        remaining_amount_minor: i.remainingAmountMinor,
        currency_code: i.currencyCode,
        status: i.status,
        occurred_at: i.occurredAt,
        note: i.note,
        created_at: i.createdAt,
        updated_at: i.updatedAt,
        version: i.version,
        deleted_at: i.deletedAt,
      };
    }
    case 'iou_settlements': {
      const st = payload as unknown as IouSettlement;
      return {
        id: st.id,
        user_id: userId,
        iou_item_id: st.iouItemId,
        settlement_transaction_id: st.settlementTransactionId,
        amount_minor: st.amountMinor,
        currency_code: st.currencyCode,
        applied_to_iou_minor: st.appliedToIouMinor,
        exchange_rate: st.exchangeRate,
        kind: st.kind,
        occurred_at: st.occurredAt,
        note: st.note,
        created_at: st.createdAt,
        updated_at: st.updatedAt,
        version: st.version,
        deleted_at: st.deletedAt,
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
      const row: Record<string, unknown> = {
        id: er.id,
        user_id: userId,
        from_currency: er.fromCurrency,
        to_currency: er.toCurrency,
        rate: er.rate,
        rate_date: er.rateDate,
        source: er.source,
        updated_at: er.updatedAt,
      };
      if (!options?.omitExchangeRateDeletedAt && er.deletedAt !== undefined) {
        row.deleted_at = er.deletedAt;
      }
      return row;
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
    budgets: (rows.budgets ?? []).map((r) => {
      const rawIds = Array.isArray(r.category_ids)
        ? (r.category_ids as unknown[]).filter((x): x is string => typeof x === 'string' && x.length > 0)
        : [];
      const legacyId = (r.category_id as string | null) ?? null;
      return {
        id: String(r.id),
        name: String(r.name),
        categoryIds: rawIds.length > 0 ? Array.from(new Set(rawIds)) : legacyId ? [legacyId] : [],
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
      };
    }),
    exchangeRates: (rows.exchange_rates ?? []).map((r) => ({
      id: String(r.id),
      fromCurrency: String(r.from_currency),
      toCurrency: String(r.to_currency),
      rate: Number(r.rate),
      rateDate: String(r.rate_date),
      source: r.source as ExchangeRate['source'],
      updatedAt: String(r.updated_at),
      deletedAt: (r.deleted_at as string | null) ?? null,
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
    iouPeople: (rows.iou_people ?? []).map((r) => ({
      id: String(r.id),
      name: String(r.name),
      avatarColor: String(r.avatar_color ?? '#34A87E'),
      notes: (r.notes as string | null) ?? null,
      isArchived: Boolean(r.is_archived),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
      version: Number(r.version ?? 1),
      deletedAt: (r.deleted_at as string | null) ?? null,
    })),
    iouItems: (rows.iou_items ?? []).map((r) => ({
      id: String(r.id),
      personId: String(r.person_id),
      direction: r.direction as IouItem['direction'],
      sourceTransactionId: (r.source_transaction_id as string | null) ?? null,
      originalAmountMinor: Number(r.original_amount_minor ?? 0),
      remainingAmountMinor: Number(r.remaining_amount_minor ?? 0),
      currencyCode: String(r.currency_code),
      status: r.status as IouItem['status'],
      occurredAt: String(r.occurred_at),
      note: (r.note as string | null) ?? null,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
      version: Number(r.version ?? 1),
      deletedAt: (r.deleted_at as string | null) ?? null,
    })),
    iouSettlements: (rows.iou_settlements ?? []).map((r) => ({
      id: String(r.id),
      iouItemId: String(r.iou_item_id),
      settlementTransactionId: (r.settlement_transaction_id as string | null) ?? null,
      amountMinor: Number(r.amount_minor ?? 0),
      currencyCode: String(r.currency_code),
      appliedToIouMinor: Number(r.applied_to_iou_minor ?? 0),
      exchangeRate: r.exchange_rate != null ? Number(r.exchange_rate) : null,
      kind: r.kind as IouSettlement['kind'],
      occurredAt: String(r.occurred_at),
      note: (r.note as string | null) ?? null,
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
  'iou_people',
  'iou_items',
  'iou_settlements',
];

const CHILD_FIRST_DELETE_ORDER: readonly SyncEntityType[] = [
  'iou_settlements',
  'iou_items',
  'iou_people',
  'recurring_occurrences',
  'goal_contributions',
  'transactions',
  'budgets',
  'recurring_rules',
  'savings_goals',
  'vehicles',
  'exchange_rates',
  'accounts',
  'categories',
];

const OPTIONAL_SYNC_TABLES: ReadonlySet<SyncEntityType> = new Set([
  'iou_people',
  'iou_items',
  'iou_settlements',
]);

function isMissingTableError(error: { code?: string; message?: string } | null | undefined, table: string): boolean {
  if (!error) return false;
  return (
    isMissingSchemaError(error, table) ||
    error.code === '42P01' ||
    error.code === 'PGRST205'
  );
}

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

function isMissingSchemaError(error: { code?: string; message?: string } | null | undefined, token?: string): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  const msg = (error.message ?? '').toLowerCase();
  if (code === '42P01' || code === '42703' || code === 'PGRST202' || code === 'PGRST204' || code === 'PGRST205') {
    return true;
  }
  if (token && msg.includes(token.toLowerCase())) {
    return msg.includes('does not exist') || msg.includes('could not find') || msg.includes('schema cache');
  }
  return false;
}

const USER_DATA_TABLES = [
  'accounts',
  'transactions',
  'budgets',
  'savings_goals',
  'vehicles',
  'recurring_rules',
] as const;

async function hasRemoteUserLedgerData(
  client: NonNullable<ReturnType<typeof getSupabaseClient>>,
  userId: string,
): Promise<boolean> {
  for (const table of USER_DATA_TABLES) {
    const { data, error } = await client
      .from(table)
      .select('id')
      .eq('user_id', userId)
      .order('id')
      .range(0, 0);
    if (error) throw new Error(table + ': ' + error.message);
    if (data && data.length > 0) return true;
  }
  return false;
}

function hasAnyActiveUserLedgerData(snapshot: Partial<DatabaseSnapshot>): boolean {
  return (
    (snapshot.accounts ?? []).some((a) => a.deletedAt == null) ||
    (snapshot.transactions ?? []).some((t) => t.deletedAt == null) ||
    (snapshot.budgets ?? []).some((b) => b.deletedAt == null) ||
    (snapshot.savingsGoals ?? []).some((g) => g.deletedAt == null) ||
    (snapshot.vehicles ?? []).some((v) => v.deletedAt == null) ||
    (snapshot.recurringRules ?? []).some((r) => r.deletedAt == null)
  );
}

async function fetchRemoteSyncState(
  client: NonNullable<ReturnType<typeof getSupabaseClient>>,
  userId: string,
): Promise<RemoteSyncState | null> {
  try {
    const query = client.from('user_sync_state') as unknown as {
      select?: (cols: string) => {
        eq: (col: string, val: string) => {
          maybeSingle?: () => Promise<{
            data: Record<string, unknown> | null;
            error: { code?: string; message?: string } | null;
          }>;
        };
      };
    };
    if (typeof query?.select !== 'function') return null;
    const eqQuery = query.select('ledger_epoch,reset_at,base_currency,settings_updated_at').eq('user_id', userId);
    if (typeof eqQuery?.maybeSingle !== 'function') return null;
    const { data, error } = await eqQuery.maybeSingle();
    if (error) {
      if (isMissingSchemaError(error, 'user_sync_state')) return null;
      return null;
    }
    if (!data) {
      return {
        ledgerEpoch: 1,
        resetAt: null,
        baseCurrency: null,
        settingsUpdatedAt: null,
      };
    }
    return {
      ledgerEpoch: Math.max(1, Number(data.ledger_epoch ?? 1)),
      resetAt: (data.reset_at as string | null) ?? null,
      baseCurrency: (data.base_currency as string | null) ?? null,
      settingsUpdatedAt: (data.settings_updated_at as string | null) ?? null,
    };
  } catch {
    return null;
  }
}

export async function syncBaseCurrencyToCloud(baseCurrency: string): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const client = getSupabaseClient();
  const user = await getSupabaseUser();
  if (!client || !user) return;
  try {
    const nowIso = new Date().toISOString();
    await client.from('user_sync_state').upsert(
      {
        user_id: user.id,
        base_currency: baseCurrency.toUpperCase(),
        settings_updated_at: nowIso,
        updated_at: nowIso,
      },
      { onConflict: 'user_id' },
    );
  } catch {
    // Non-fatal if migration 002_sync_v2 is not yet applied or device is offline.
  }
}

export async function resetCloudLedger(params?: {
  baseCurrency?: string | null;
}): Promise<CloudResetResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, ledgerEpoch: null, resetAt: null, error: 'Cloud Sync is not configured.' };
  }
  const client = getSupabaseClient();
  const user = await getSupabaseUser();
  if (!client || !user) {
    return { ok: false, ledgerEpoch: null, resetAt: null, error: 'Sign in first to reset cloud data.' };
  }

  try {
    if (typeof client.rpc === 'function') {
      const { data, error } = await client.rpc('reset_user_ledger', {
        p_base_currency: params?.baseCurrency ?? null,
      });
      if (!error) {
        const row = Array.isArray(data)
          ? (data[0] as Record<string, unknown> | undefined)
          : (data as Record<string, unknown> | null);
        return {
          ok: true,
          ledgerEpoch: row?.ledger_epoch != null ? Number(row.ledger_epoch) : 2,
          resetAt: (row?.reset_at as string | null) ?? new Date().toISOString(),
        };
      }
      if (!isMissingSchemaError(error, 'reset_user_ledger')) {
        return {
          ok: false,
          ledgerEpoch: null,
          resetAt: null,
          error: error.message || 'Could not reset cloud ledger.',
        };
      }
    }

    // Fallback when 002_sync_v2.sql has not been applied yet:
    // delete all rows in strict child-before-parent foreign-key order via RLS.
    for (const table of CHILD_FIRST_DELETE_ORDER) {
      const { error } = await client.from(table).delete().eq('user_id', user.id);
      if (error) {
        return {
          ok: false,
          ledgerEpoch: null,
          resetAt: null,
          usedFallback: true,
          error: `${table}: ${error.message}`,
        };
      }
    }

    const nowIso = new Date().toISOString();
    let nextEpoch = 2;
    const prevState = await fetchRemoteSyncState(client, user.id);
    if (prevState) {
      nextEpoch = prevState.ledgerEpoch + 1;
      await client.from('user_sync_state').upsert(
        {
          user_id: user.id,
          ledger_epoch: nextEpoch,
          reset_at: nowIso,
          base_currency: params?.baseCurrency ?? null,
          settings_updated_at: nowIso,
          updated_at: nowIso,
        },
        { onConflict: 'user_id' },
      );
    }

    return {
      ok: true,
      ledgerEpoch: nextEpoch,
      resetAt: nowIso,
      usedFallback: true,
    };
  } catch (err) {
    return {
      ok: false,
      ledgerEpoch: null,
      resetAt: null,
      error: err instanceof Error ? err.message : 'Could not reset cloud ledger.',
    };
  }
}

export async function deleteCloudAccount(): Promise<DeleteAccountResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: 'Cloud Sync is not configured.' };
  }
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, error: 'Cloud Sync client is unavailable.' };
  }

  try {
    const { data: sessionData, error: sessionErr } = await client.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    if (sessionErr || !accessToken) {
      return { ok: false, error: 'Sign in first to delete your account.' };
    }

    const { url, anonKey } = getSupabaseEnvConfig();
    const endpoint = `${url.replace(/\/+$/, '')}/functions/v1/delete-account`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        apikey: anonKey,
        'Content-Type': 'application/json',
      },
      body: '{}',
    });

    if (response.status === 404) {
      return {
        ok: false,
        error:
          'Account deletion service is not deployed yet. Deploy the Supabase "delete-account" Edge Function first.',
      };
    }

    const body = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!response.ok || !body.ok) {
      return {
        ok: false,
        error: body.error || `Account deletion failed (${response.status}).`,
      };
    }

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to reach account deletion service.',
    };
  }
}

export async function checkRemoteUserHasLedgerData(): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const client = getSupabaseClient();
  const user = await getSupabaseUser().catch(() => null);
  if (!client || !user) return false;
  try {
    return await hasRemoteUserLedgerData(client, user.id);
  } catch {
    return false;
  }
}

export async function runSyncCycle(params: {
  db?: DatabaseRepository;
  lastSyncedAt: string | null;
  ownerId?: string;
  syncEpoch?: number;
  bindOwner?: (userId: string) => Promise<void>;
  fullPull?: boolean;
  guestConflictResolution?: 'merge' | 'use_cloud';
}): Promise<SyncCycleResult> {
  // Keep edits made during a multi-table pull eligible for the next cycle.
  const startedAt = new Date().toISOString();
  const db = params.db ?? getDatabase();
  let outbox = await db.getOutboxItems();

  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      skipped: true,
      isConfigured: false,
      pushed: 0,
      pulled: 0,
      removed: 0,
      pendingCount: outbox.length,
      syncedAt: params.lastSyncedAt,
      syncEpoch: params.syncEpoch ?? null,
      remoteBaseCurrency: null,
      remoteResetDetected: false,
      remoteLedgerEmpty: false,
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
      removed: 0,
      pendingCount: outbox.length,
      syncedAt: params.lastSyncedAt,
      syncEpoch: params.syncEpoch ?? null,
      remoteBaseCurrency: null,
      remoteResetDetected: false,
      remoteLedgerEmpty: false,
      userEmail: null,
      error: 'Sign in to your sync account to synchronize.',
    };
  }

  const stopped = (error: string): SyncCycleResult => ({
    ok: false,
    skipped: true,
    isConfigured: true,
    pushed: 0,
    pulled: 0,
    removed: 0,
    pendingCount: outbox.length,
    syncedAt: params.lastSyncedAt,
    syncEpoch: params.syncEpoch ?? null,
    remoteBaseCurrency: null,
    remoteResetDetected: false,
    remoteLedgerEmpty: false,
    userEmail: user.email,
    error,
  });

  if (params.ownerId && params.ownerId !== user.id) {
    return stopped('This ledger belongs to another account. Sign in to the original account to sync.');
  }

  // 1. Check cloud epoch / reset state before pushing anything so stale devices never
  //    resurrect data after a cloud reset or backup replace on another device.
  const remoteState = await fetchRemoteSyncState(client, user.id);
  const localEpoch = params.syncEpoch ?? (params.ownerId && params.lastSyncedAt ? 1 : 0);
  let remoteResetDetected = false;
  let effectiveLastSyncedAt = params.lastSyncedAt;
  let effectiveFullPull = Boolean(params.fullPull);

  if (remoteState && localEpoch > 0 && remoteState.ledgerEpoch > localEpoch) {
    remoteResetDetected = true;
    effectiveLastSyncedAt = null;
    effectiveFullPull = true;
    const localSnap = await db.loadFullSnapshot();
    await db.wipeAllData({
      ...localSnap.settings,
      baseCurrency: remoteState.baseCurrency ?? localSnap.settings.baseCurrency,
      cloudSyncEnabled: true,
      syncOwnerId: user.id,
      syncEpoch: remoteState.ledgerEpoch,
      lastSyncedAt: null,
      lastUsedAccountId: null,
      recentCategoryIds: [],
    });
    outbox = [];
  }

  // 2. Seed pre-existing local rows ONLY on genuine first-time link to a cloud account
  //    (never on explicit fullPull for an already-linked device, and never after a remote reset).
  //    If the user entered as a guest (created local data with no owner) and then signs in
  //    to an existing cloud account that already has data, discard the guest ledger instead
  //    of merging/uploading it into the real account.
  const isInitialLink = !params.ownerId && !effectiveLastSyncedAt && !remoteResetDetected;
  if (isInitialLink) {
    try {
      const local = await db.loadFullSnapshot();
      await params.bindOwner?.(user.id);
      const localHasUserData = hasAnyActiveUserLedgerData(local);
      const cloudWasReset = Boolean(remoteState?.resetAt);
      const cloudHasUserData = localHasUserData
        ? await hasRemoteUserLedgerData(client, user.id)
        : false;

      if (localHasUserData && cloudHasUserData && params.guestConflictResolution !== 'merge') {
        remoteResetDetected = true;
        effectiveFullPull = true;
        await db.wipeAllData({
          ...local.settings,
          baseCurrency: remoteState?.baseCurrency ?? local.settings.baseCurrency,
          cloudSyncEnabled: true,
          syncOwnerId: user.id,
          syncEpoch: remoteState?.ledgerEpoch ?? (params.syncEpoch || 1),
          lastSyncedAt: null,
          lastUsedAccountId: null,
          recentCategoryIds: [],
        });
        outbox = [];
      } else if (!cloudWasReset || localHasUserData) {
        const tables: Record<SyncEntityType, readonly { id: string }[]> = {
          accounts: local.accounts,
          categories: orderCategoriesParentFirst(local.categories),
          vehicles: local.vehicles,
          transactions: local.transactions,
          budgets: local.budgets,
          exchange_rates: local.exchangeRates,
          savings_goals: local.savingsGoals,
          goal_contributions: local.goalContributions,
          recurring_rules: local.recurringRules,
          recurring_occurrences: local.recurringOccurrences,
          iou_people: local.iouPeople ?? [],
          iou_items: local.iouItems ?? [],
          iou_settlements: local.iouSettlements ?? [],
        };
        for (const table of SYNC_TABLE_ORDER) {
          const rows = tables[table];
          for (let i = 0; i < rows.length; i += 250) {
            const batch = rows.slice(i, i + 250).map((item) => toRemoteRow(table, user.id, { ...item }));
            let { error } = await client.from(table).upsert(batch, {
              onConflict: 'user_id,id',
              ignoreDuplicates: true,
            });
            if (error && table === 'exchange_rates' && isMissingSchemaError(error, 'deleted_at')) {
              const fallbackBatch = rows
                .slice(i, i + 250)
                .map((item) =>
                  toRemoteRow(table, user.id, { ...item }, { omitExchangeRateDeletedAt: true }),
                );
              const retry = await client.from(table).upsert(fallbackBatch, {
                onConflict: 'user_id,id',
                ignoreDuplicates: true,
              });
              error = retry.error;
            }
            if (error) return stopped(table + ': ' + error.message);
          }
        }
      }
    } catch (error) {
      return stopped(error instanceof Error ? error.message : 'Could not start sync.');
    }
  } else if (!params.ownerId) {
    await params.bindOwner?.(user.id);
  }

  let pushed = 0;
  let pulled = 0;
  let removed = 0;
  const succeededOutboxIds: string[] = [];

  // 3. Deduplicate outbox per (entityType, entityId), keeping the latest item while preserving older IDs for cleanup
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

  // 4. Push queued outbox changes in parent-first dependency order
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
        const payload = JSON.parse(item.payloadJson) as Record<string, unknown>;
        if (item.operation === 'delete' && table === 'exchange_rates') {
          const hasFullRate =
            typeof payload.fromCurrency === 'string' && typeof payload.toCurrency === 'string';
          if (hasFullRate) {
            const row = toRemoteRow(table, user.id, payload);
            const { error } = await client.from(table).upsert(row, { onConflict: 'user_id,id' });
            if (error) {
              if (isMissingSchemaError(error, 'deleted_at')) {
                const del = await client
                  .from(table)
                  .delete()
                  .eq('id', item.entityId)
                  .eq('user_id', user.id);
                if (del.error) throw new Error(del.error.message);
              } else {
                throw new Error(error.message);
              }
            }
          } else {
            const { error } = await client
              .from(table)
              .delete()
              .eq('id', item.entityId)
              .eq('user_id', user.id);
            if (error) throw new Error(error.message);
          }
        } else {
          const row = toRemoteRow(table, user.id, payload);
          let { error } = await client.from(table).upsert(row, { onConflict: 'user_id,id' });
          if (error && table === 'exchange_rates' && isMissingSchemaError(error, 'deleted_at')) {
            const fallbackRow = toRemoteRow(table, user.id, payload, {
              omitExchangeRateDeletedAt: true,
            });
            const retry = await client
              .from(table)
              .upsert(fallbackRow, { onConflict: 'user_id,id' });
            error = retry.error;
          }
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

  // 5. Pull from Supabase (full reconciliation on fullPull/first-sync/reset, incremental otherwise)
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
    iou_people: [],
    iou_items: [],
    iou_settlements: [],
  };

  const doFullPull = Boolean(effectiveFullPull || !effectiveLastSyncedAt || remoteResetDetected);
  let useServerTimestamp = Boolean(remoteState);

  try {
    const pullSince = !doFullPull && effectiveLastSyncedAt ? computePullSince(effectiveLastSyncedAt) : null;

    for (const table of SYNC_TABLE_ORDER) {
      const legacyTsColumn = table === 'recurring_occurrences' ? 'created_at' : 'updated_at';
      const pageSize = 500;

      const fetchTable = async (tsColumn: string | null): Promise<Record<string, unknown>[]> => {
        const collected: Record<string, unknown>[] = [];
        for (let start = 0; ; start += pageSize) {
          let query = client.from(table).select('*').eq('user_id', user.id).order('id');
          if (tsColumn && pullSince) {
            query = query.gte(tsColumn, pullSince);
          }
          const { data, error } = await query.range(start, start + pageSize - 1);
          if (error) {
            throw error;
          }
          if (!data?.length) break;
          collected.push(...data);
          if (data.length < pageSize) break;
        }
        return collected;
      };

      let tableRows: Record<string, unknown>[];
      if (!doFullPull && useServerTimestamp) {
        try {
          tableRows = await fetchTable('server_updated_at');
        } catch (err) {
          const pgErr = err as { code?: string; message?: string };
          if (OPTIONAL_SYNC_TABLES.has(table) && isMissingTableError(pgErr, table)) {
            tableRows = [];
          } else if (isMissingSchemaError(pgErr, 'server_updated_at')) {
            useServerTimestamp = false;
            tableRows = await fetchTable(legacyTsColumn);
          } else {
            throw new Error(table + ': ' + (pgErr.message ?? 'Sync pull failed'));
          }
        }
      } else {
        try {
          tableRows = await fetchTable(doFullPull ? null : legacyTsColumn);
        } catch (err) {
          const pgErr = err as { code?: string; message?: string };
          if (OPTIONAL_SYNC_TABLES.has(table) && isMissingTableError(pgErr, table)) {
            tableRows = [];
          } else {
            throw new Error(table + ': ' + (pgErr.message ?? 'Sync pull failed'));
          }
        }
      }

      remoteRows[table].push(...tableRows);
      pulled += tableRows.length;
    }

    const remainingOutbox = await db.getOutboxItems();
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
      iouPeople: partial.iouPeople ?? [],
      iouItems: partial.iouItems ?? [],
      iouSettlements: partial.iouSettlements ?? [],
      syncOutbox: [],
      monthlyReports: [],
    };

    if (doFullPull) {
      const pendingKeys = new Set(remainingOutbox.map((o) => `${o.entityType}::${o.entityId}`));
      const mergeRes = await db.reconcileFullRemoteData(incomingSnapshot, pendingKeys);
      removed = mergeRes.removed ?? 0;
    } else if (pulled > 0) {
      await db.mergeAllData(incomingSnapshot);
    }

    const remoteLedgerEmpty = doFullPull && !hasAnyActiveUserLedgerData(partial);
    const syncedAt = remainingOutbox.length ? effectiveLastSyncedAt : startedAt;
    const nextEpoch = remoteState?.ledgerEpoch ?? (params.syncEpoch || 1);

    return {
      ok: remainingOutbox.length === 0,
      skipped: false,
      isConfigured: true,
      pushed,
      pulled,
      removed,
      pendingCount: remainingOutbox.length,
      syncedAt,
      syncEpoch: nextEpoch,
      remoteBaseCurrency: remoteState?.baseCurrency ?? null,
      remoteResetDetected,
      remoteLedgerEmpty,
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
      removed,
      pendingCount: remainingOutbox.length,
      syncedAt: effectiveLastSyncedAt,
      syncEpoch: remoteState?.ledgerEpoch ?? params.syncEpoch ?? null,
      remoteBaseCurrency: remoteState?.baseCurrency ?? null,
      remoteResetDetected,
      remoteLedgerEmpty: false,
      userEmail: user.email,
      error: err instanceof Error ? err.message : 'Sync pull failed.',
    };
  }
}

const REALTIME_TABLES = [
  'user_sync_state',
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
  'iou_people',
  'iou_items',
  'iou_settlements',
] as const;

/**
 * Subscribes to Supabase Realtime postgres_changes for the signed-in user across all
 * synced tables + user_sync_state (for instant cross-device cloud resets).
 */
export function subscribeToRealtimeSync(
  userId: string,
  onRemoteChange: (table: string) => void,
): () => void {
  const client = getSupabaseClient();
  if (!client || !userId || typeof client.channel !== 'function') {
    return () => {};
  }

  try {
    const channel = client.channel(`pochette-sync-${userId}`);
    for (const table of REALTIME_TABLES) {
      channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table,
          filter: `user_id=eq.${userId}`,
        },
        () => {
          onRemoteChange(table);
        },
      );
    }
    channel.subscribe();
    return () => {
      try {
        void client.removeChannel(channel);
      } catch {
        // Ignore cleanup errors on shutdown
      }
    };
  } catch {
    return () => {};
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
