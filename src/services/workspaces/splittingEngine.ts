import type {
  ExpenseSettlement,
  ExpenseSplit,
  ExpenseSplitParticipant,
  SplitMethod,
  WorkspaceMember,
} from '@/types/workspaces';
import type { ExchangeRate, Transaction } from '@/types/domain';
import { convertMinorAmount, resolveExchangeRate } from '@/utils/money';
import { generateId } from '@/utils/id';

export interface SplitParticipantInput {
  userId: string;
  displayName: string;
  /** Exact amount in minor units (for 'exact'), percentage 0-100 (for 'percentage'), or weight > 0 (for 'shares'). Ignored for 'equal'. */
  value?: number;
}

export interface ComputeSplitParams {
  splitId?: string;
  workspaceId: string;
  transactionId: string;
  paidByUserId: string;
  paidByName: string;
  payers?: { userId: string; displayName: string; paidAmountMinor: number }[];
  method: SplitMethod;
  totalAmountMinor: number;
  currencyCode: string;
  exchangeRateToBase?: number | null;
  notes?: string | null;
  participants: readonly SplitParticipantInput[];
  createdByUserId?: string | null;
  nowIso?: string;
}

export interface MemberSplitBalance {
  userId: string;
  displayName: string;
  /** Positive means others owe this member; negative means this member owes others (in workspace base currency minor units). */
  netBalanceMinor: number;
  totalPaidMinor: number;
  totalOwedMinor: number;
  totalSettledPaidMinor: number;
  totalSettledReceivedMinor: number;
}

export interface SuggestedSettlement {
  fromUserId: string;
  fromName: string;
  toUserId: string;
  toName: string;
  amountMinor: number;
  currencyCode: string;
}

/**
 * Pure, integer-exact expense splitting calculator.
 *
 * Guarantees:
 * - Every participant's `owedAmountMinor` is a non-negative integer in minor units.
 * - Sum of all `owedAmountMinor` ALWAYS equals `totalAmountMinor` exactly.
 * - Remainder pennies from integer division are distributed deterministically
 *   (largest fractional remainder first, tie-broken by participant order, never
 *   dropping or creating phantom cents).
 */
export function buildExpenseSplit(params: ComputeSplitParams): ExpenseSplit {
  const total = Math.max(0, Math.round(params.totalAmountMinor));
  const uniqueParticipants = deduplicateParticipants(params.participants);
  if (uniqueParticipants.length === 0) {
    throw new Error('Select at least one member to split this expense.');
  }
  if (total <= 0) {
    throw new Error('Split amount must be greater than zero.');
  }

  if (params.payers && params.payers.length > 0) {
    const payerSum = params.payers.reduce((acc, p) => acc + Math.max(0, Math.round(p.paidAmountMinor)), 0);
    if (payerSum !== total) {
      throw new Error('Combined payer amounts must equal the expense total.');
    }
  }

  const splitId = params.splitId ?? generateId();
  const nowIso = params.nowIso ?? new Date().toISOString();
  const allocations = allocateAmounts(params.method, total, uniqueParticipants);

  const payerIds = new Set(
    params.payers && params.payers.length > 0
      ? params.payers.filter((p) => p.paidAmountMinor > 0).map((p) => p.userId)
      : [params.paidByUserId],
  );

  const participants: ExpenseSplitParticipant[] = uniqueParticipants.map((p, idx) => ({
    id: generateId(),
    splitId,
    workspaceId: params.workspaceId,
    userId: p.userId,
    displayName: p.displayName,
    owedAmountMinor: allocations[idx].owedAmountMinor,
    shareValue: allocations[idx].shareValue,
    isPayer: payerIds.has(p.userId),
  }));

  return {
    id: splitId,
    workspaceId: params.workspaceId,
    transactionId: params.transactionId,
    paidByUserId: params.paidByUserId,
    paidByName: params.paidByName,
    payers: params.payers && params.payers.length > 0 ? params.payers : undefined,
    method: params.method,
    totalAmountMinor: total,
    currencyCode: params.currencyCode.toUpperCase(),
    exchangeRateToBase: params.exchangeRateToBase ?? null,
    notes: params.notes?.trim() || null,
    participants,
    createdByUserId: params.createdByUserId ?? params.paidByUserId,
    createdAt: nowIso,
    updatedAt: nowIso,
    version: 1,
    deletedAt: null,
  };
}

function deduplicateParticipants(list: readonly SplitParticipantInput[]): SplitParticipantInput[] {
  const seen = new Set<string>();
  const result: SplitParticipantInput[] = [];
  for (const item of list) {
    if (!item.userId || seen.has(item.userId)) continue;
    seen.add(item.userId);
    result.push(item);
  }
  return result;
}

function allocateAmounts(
  method: SplitMethod,
  total: number,
  participants: readonly SplitParticipantInput[],
): { owedAmountMinor: number; shareValue: number | null }[] {
  const n = participants.length;

  if (method === 'equal') {
    const base = Math.floor(total / n);
    let rem = total - base * n;
    return participants.map(() => {
      const extra = rem > 0 ? 1 : 0;
      if (rem > 0) rem -= 1;
      return { owedAmountMinor: base + extra, shareValue: 1 };
    });
  }

  if (method === 'exact') {
    const values = participants.map((p) => Math.max(0, Math.round(p.value ?? 0)));
    const sum = values.reduce((a, b) => a + b, 0);
    if (sum !== total) {
      throw new Error('Exact split amounts must add up to the full transaction amount.');
    }
    return values.map((v) => ({ owedAmountMinor: v, shareValue: v }));
  }

  if (method === 'percentage') {
    const pcts = participants.map((p) => Number(p.value ?? 0));
    if (pcts.some((v) => !Number.isFinite(v) || v < 0)) {
      throw new Error('Split percentages must be non-negative numbers.');
    }
    const pctSum = pcts.reduce((a, b) => a + b, 0);
    if (Math.abs(pctSum - 100) > 0.05) {
      throw new Error(`Split percentages must total 100% (currently ${pctSum.toFixed(1)}%).`);
    }
    return distributeByWeights(total, pcts, (w) => Math.round(w * 100));
  }

  // method === 'shares'
  const weights = participants.map((p) => Number(p.value ?? 1));
  if (weights.some((w) => !Number.isFinite(w) || w < 0)) {
    throw new Error('Split shares must be non-negative numbers.');
  }
  const weightSum = weights.reduce((a, b) => a + b, 0);
  if (weightSum <= 0) {
    throw new Error('At least one participant must have a positive share.');
  }
  return distributeByWeights(total, weights, (w) => w);
}

/**
 * Largest-remainder (Hamilton) method for exact integer minor-unit distribution.
 */
function distributeByWeights(
  total: number,
  weights: readonly number[],
  storeShareValue: (w: number) => number,
): { owedAmountMinor: number; shareValue: number }[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  const raw = weights.map((w, idx) => {
    const exact = (total * w) / sum;
    const floored = Math.floor(exact);
    return { idx, floored, remainder: exact - floored, shareValue: storeShareValue(w) };
  });

  let leftover = total - raw.reduce((acc, r) => acc + r.floored, 0);
  const ranked = [...raw].sort((a, b) => b.remainder - a.remainder || a.idx - b.idx);
  for (let i = 0; i < ranked.length && leftover > 0; i += 1) {
    ranked[i].floored += 1;
    leftover -= 1;
  }

  return raw.map((r) => ({
    owedAmountMinor: r.floored,
    shareValue: r.shareValue,
  }));
}

/**
 * Reconciles an existing split when its linked transaction's amount changes.
 * Re-applies equal/percentage/shares proportions or scales exact amounts safely.
 */
export function reconcileSplitToTransactionAmount(
  split: ExpenseSplit,
  newAmountMinor: number,
  nowIso = new Date().toISOString(),
): ExpenseSplit {
  const cleanTotal = Math.max(0, Math.round(newAmountMinor));
  if (cleanTotal === split.totalAmountMinor || cleanTotal <= 0) return split;

  const methodForRecompute: SplitMethod = split.method === 'exact' ? 'shares' : split.method;
  const inputs: SplitParticipantInput[] = split.participants.map((p) => ({
    userId: p.userId,
    displayName: p.displayName,
    value:
      methodForRecompute === 'percentage'
        ? (p.shareValue ?? 0) / 100
        : methodForRecompute === 'shares'
          ? Math.max(0, p.owedAmountMinor || (p.shareValue ?? 1))
          : 1,
  }));

  const rebuilt = buildExpenseSplit({
    splitId: split.id,
    workspaceId: split.workspaceId,
    transactionId: split.transactionId,
    paidByUserId: split.paidByUserId,
    paidByName: split.paidByName,
    method: methodForRecompute,
    totalAmountMinor: cleanTotal,
    currencyCode: split.currencyCode,
    exchangeRateToBase: split.exchangeRateToBase,
    notes: split.notes,
    participants: inputs,
    createdByUserId: split.createdByUserId,
    nowIso,
  });

  return {
    ...rebuilt,
    method: split.method,
    createdAt: split.createdAt,
    version: split.version + 1,
  };
}

function toBaseMinor(
  amountMinor: number,
  currencyCode: string,
  baseCurrency: string,
  explicitRate: number | null | undefined,
  exchangeRates: readonly ExchangeRate[],
): number {
  const cur = currencyCode.toUpperCase();
  const base = baseCurrency.toUpperCase();
  if (cur === base) return Math.round(amountMinor);

  const rate =
    explicitRate && explicitRate > 0
      ? explicitRate
      : resolveExchangeRate(cur, base, exchangeRates)?.rate ?? null;

  if (!rate) return Math.round(amountMinor);
  return convertMinorAmount(Math.round(amountMinor), cur, base, rate) ?? Math.round(amountMinor);
}

/**
 * Computes net balances across all active splits and settlements in a workspace.
 *
 * Strictly ignores:
 * - Soft-deleted splits
 * - Splits whose linked transaction was deleted (prevents ghost debts!)
 * - Soft-deleted settlements
 *
 * Never mutates account balances — obligations between members are tracked
 * independently from wallet balances so expenses are never double-counted.
 */
export function computeWorkspaceSplitBalances(params: {
  splits: readonly ExpenseSplit[];
  settlements: readonly ExpenseSettlement[];
  transactions?: readonly Transaction[];
  members?: readonly WorkspaceMember[];
  baseCurrency: string;
  exchangeRates: readonly ExchangeRate[];
}): {
  balances: MemberSplitBalance[];
  suggestions: SuggestedSettlement[];
  totalUnsettledMinor: number;
} {
  const { splits, settlements, transactions, members = [], baseCurrency, exchangeRates } = params;

  const activeTxMap = transactions
    ? new Map(transactions.filter((t) => !t.deletedAt).map((t) => [t.id, t]))
    : null;

  const map = new Map<string, MemberSplitBalance>();

  const ensureMember = (userId: string, displayName: string): MemberSplitBalance => {
    let entry = map.get(userId);
    if (!entry) {
      entry = {
        userId,
        displayName: displayName || 'Member',
        netBalanceMinor: 0,
        totalPaidMinor: 0,
        totalOwedMinor: 0,
        totalSettledPaidMinor: 0,
        totalSettledReceivedMinor: 0,
      };
      map.set(userId, entry);
    } else if (displayName && entry.displayName === 'Member') {
      entry.displayName = displayName;
    }
    return entry;
  };

  for (const m of members) {
    if (!m.removedAt) ensureMember(m.userId, m.displayName);
  }

  for (const rawSplit of splits) {
    if (rawSplit.deletedAt) continue;
    // Skip splits whose underlying transaction has been soft-deleted
    let split = rawSplit;
    if (activeTxMap) {
      const tx = activeTxMap.get(rawSplit.transactionId);
      if (!tx) continue;
      if (tx.amountMinor !== rawSplit.totalAmountMinor && tx.amountMinor > 0) {
        split = reconcileSplitToTransactionAmount(rawSplit, tx.amountMinor);
      }
    }

    const rate = split.exchangeRateToBase;
    if (split.payers && split.payers.length > 0) {
      for (const payer of split.payers) {
        const paidBase = toBaseMinor(payer.paidAmountMinor, split.currencyCode, baseCurrency, rate, exchangeRates);
        const rec = ensureMember(payer.userId, payer.displayName);
        rec.totalPaidMinor += paidBase;
        rec.netBalanceMinor += paidBase;
      }
    } else {
      const paidBase = toBaseMinor(split.totalAmountMinor, split.currencyCode, baseCurrency, rate, exchangeRates);
      const payerRec = ensureMember(split.paidByUserId, split.paidByName);
      payerRec.totalPaidMinor += paidBase;
      payerRec.netBalanceMinor += paidBase;
    }

    // Convert participant shares cleanly so total owed in base currency equals total paid in base currency
    const totalBase = toBaseMinor(split.totalAmountMinor, split.currencyCode, baseCurrency, rate, exchangeRates);
    const participantWeights = split.participants.map((p) => Math.max(0, p.owedAmountMinor));
    const weightSum = participantWeights.reduce((a, b) => a + b, 0);
    const owedAllocations =
      weightSum > 0
        ? distributeByWeights(totalBase, participantWeights, (w) => w)
        : split.participants.map(() => ({ owedAmountMinor: 0, shareValue: 0 }));

    split.participants.forEach((p, idx) => {
      const owedBase = owedAllocations[idx].owedAmountMinor;
      const rec = ensureMember(p.userId, p.displayName);
      rec.totalOwedMinor += owedBase;
      rec.netBalanceMinor -= owedBase;
    });
  }

  for (const s of settlements) {
    if (s.deletedAt || s.amountMinor <= 0) continue;
    const amtBase = toBaseMinor(s.amountMinor, s.currencyCode, baseCurrency, s.exchangeRateToBase, exchangeRates);
    const from = ensureMember(s.fromUserId, s.fromName);
    const to = ensureMember(s.toUserId, s.toName);
    // Debtor paying creditor increases debtor's net balance (less debt) and decreases creditor's net balance
    from.totalSettledPaidMinor += amtBase;
    from.netBalanceMinor += amtBase;
    to.totalSettledReceivedMinor += amtBase;
    to.netBalanceMinor -= amtBase;
  }

  const balances = Array.from(map.values()).sort((a, b) => b.netBalanceMinor - a.netBalanceMinor);

  // Greedy minimum-transfer debt simplification (informational suggestions only)
  const debtors = balances
    .filter((b) => b.netBalanceMinor < 0)
    .map((b) => ({ userId: b.userId, name: b.displayName, remaining: -b.netBalanceMinor }))
    .sort((a, b) => b.remaining - a.remaining);

  const creditors = balances
    .filter((b) => b.netBalanceMinor > 0)
    .map((b) => ({ userId: b.userId, name: b.displayName, remaining: b.netBalanceMinor }))
    .sort((a, b) => b.remaining - a.remaining);

  const suggestions: SuggestedSettlement[] = [];
  let di = 0;
  let ci = 0;
  while (di < debtors.length && ci < creditors.length) {
    const debtor = debtors[di];
    const creditor = creditors[ci];
    const transfer = Math.min(debtor.remaining, creditor.remaining);
    if (transfer > 0) {
      suggestions.push({
        fromUserId: debtor.userId,
        fromName: debtor.name,
        toUserId: creditor.userId,
        toName: creditor.name,
        amountMinor: transfer,
        currencyCode: baseCurrency.toUpperCase(),
      });
    }
    debtor.remaining -= transfer;
    creditor.remaining -= transfer;
    if (debtor.remaining <= 0) di += 1;
    if (creditor.remaining <= 0) ci += 1;
  }

  const totalUnsettledMinor = suggestions.reduce((sum, s) => sum + s.amountMinor, 0);

  return { balances, suggestions, totalUnsettledMinor };
}
