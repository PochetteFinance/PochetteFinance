import type {
  RecurrenceFrequency,
  RecurringOccurrence,
  RecurringRule,
  TransactionType,
} from '@/types/domain';
import { AMBIGUOUS_SUBSCRIPTION_BRANDS, matchSubscriptionBrand } from './subscriptionBrands';

export interface RecurringRuleMatch {
  rule: RecurringRule;
  dueDate: string;
  /** Signed calendar days: 0 = due today, negative = early (e.g. -2 = due in 2 days), positive = overdue. */
  daysFromDue: number;
  dueLabel: string;
  /** True when the transaction falls close enough to the deadline to preselect linking. */
  isNearDeadline: boolean;
  score: number;
}

export interface NewSubscriptionSuggestion {
  brandLabel: string;
  suggestedTitle: string;
  suggestedFrequency: RecurrenceFrequency;
}

const SUBSCRIPTION_KEYWORD_RE =
  /\b(subscription|subscr|sub|plan|premium|plus|pro|monthly|annual|yearly|membership|renewal|renew|recurring|billing|apple\s*one|apple\s*care|prime\s*video|amazon\s*prime|youtube\s*premium|yt\s*premium|uber\s*one)\b/i;

const YEARLY_KEYWORD_RE = /\b(annual|annually|yearly|per\s*year|\/yr|12\s*months)\b/i;

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'inc',
  'llc',
  'ltd',
  'com',
  'net',
  'org',
  'bill',
  'payment',
  'pay',
  'card',
  'charge',
  'subscr',
  'subscription',
  'monthly',
  'plan',
  'online',
  'pos',
]);

function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s+]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function significantTokens(raw: string): string[] {
  return normalizeText(raw)
    .split(' ')
    .filter((token) => token.length >= 3 && !STOP_WORDS.has(token));
}

function parseDateKeyUtcMs(dateKey: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  return Date.UTC(year, month, day);
}

/**
 * Signed difference in calendar days: `txDateKey - dueDateKey`.
 *  0 => due today
 * -2 => tx is 2 days before due date ("Due in 2 days")
 * +3 => tx is 3 days after due date ("3 days overdue")
 */
export function diffCalendarDays(txDateKey: string, dueDateKey: string): number | null {
  const txMs = parseDateKeyUtcMs(txDateKey);
  const dueMs = parseDateKeyUtcMs(dueDateKey);
  if (txMs === null || dueMs === null) return null;
  return Math.round((txMs - dueMs) / 86_400_000);
}

export function formatDueDeltaLabel(daysFromDue: number): string {
  if (daysFromDue === 0) return 'Due today';
  if (daysFromDue === -1) return 'Due tomorrow';
  if (daysFromDue < -1) return `Due in ${Math.abs(daysFromDue)} days`;
  if (daysFromDue === 1) return '1 day overdue';
  return `${daysFromDue} days overdue`;
}

function titlesMatch(txText: string, ruleTitle: string): { matched: boolean; strong: boolean } {
  const txBrand = matchSubscriptionBrand(txText);
  const ruleBrand = matchSubscriptionBrand(ruleTitle);
  if (txBrand && ruleBrand && txBrand.label === ruleBrand.label) {
    return { matched: true, strong: true };
  }

  const normTx = normalizeText(txText);
  const normRule = normalizeText(ruleTitle);
  if (!normTx || !normRule) return { matched: false, strong: false };

  if (normTx === normRule) return { matched: true, strong: true };
  if (normRule.length >= 4 && normTx.includes(normRule)) return { matched: true, strong: true };
  if (normTx.length >= 4 && normRule.includes(normTx)) return { matched: true, strong: false };

  const txTokens = significantTokens(txText);
  const ruleTokens = significantTokens(ruleTitle);
  if (txTokens.length === 0 || ruleTokens.length === 0) return { matched: false, strong: false };

  const txSet = new Set(txTokens);
  const overlap = ruleTokens.filter((t) => txSet.has(t));
  if (overlap.length > 0 && overlap.length / ruleTokens.length >= 0.5) {
    return { matched: true, strong: overlap.length === ruleTokens.length };
  }

  return { matched: false, strong: false };
}

export interface FindMatchingRecurringParams {
  rules: readonly RecurringRule[];
  occurrences: readonly RecurringOccurrence[];
  txType: TransactionType;
  merchant: string;
  notes?: string | null;
  amountMinor?: number | null;
  currencyCode?: string | null;
  dateKey: string;
}

/**
 * Finds the best active, unpaid recurring rule matching a transaction being
 * entered or reviewed from Smart Capture.
 */
export function findMatchingRecurringRule(
  params: FindMatchingRecurringParams,
): RecurringRuleMatch | null {
  const { rules, occurrences, txType, merchant, notes, amountMinor, currencyCode, dateKey } = params;
  if (txType === 'adjustment') return null;

  const combinedText = [merchant, notes ?? ''].filter(Boolean).join(' ').trim();
  if (!combinedText) return null;

  const handledByRuleAndDate = new Set(
    occurrences
      .filter((o) => o.status === 'confirmed' || o.status === 'skipped')
      .map((o) => `${o.recurringId}::${o.dueDate}`),
  );

  const upperCurrency = currencyCode?.trim().toUpperCase() || null;
  let best: RecurringRuleMatch | null = null;

  for (const rule of rules) {
    if (rule.deletedAt || rule.isPaused) continue;
    if (rule.type !== txType) continue;
    if (upperCurrency && rule.currencyCode.toUpperCase() !== upperCurrency) continue;
    if (handledByRuleAndDate.has(`${rule.id}::${rule.nextDueDate}`)) continue;

    const titleCheck = titlesMatch(combinedText, rule.title);
    if (!titleCheck.matched) continue;

    const daysFromDue = diffCalendarDays(dateKey, rule.nextDueDate);
    if (daysFromDue === null) continue;
    // Match window: up to 7 days early, up to 21 days overdue
    if (daysFromDue < -7 || daysFromDue > 21) continue;

    let amountScore = 0;
    if (amountMinor && amountMinor > 0 && rule.amountMinor > 0) {
      const diffRatio = Math.abs(amountMinor - rule.amountMinor) / rule.amountMinor;
      if (diffRatio > 0.25) continue;
      if (diffRatio === 0) amountScore = 30;
      else if (diffRatio <= 0.05) amountScore = 20;
      else amountScore = 10;
    }

    const proximityScore = Math.max(0, 25 - Math.abs(daysFromDue) * 2);
    const titleScore = titleCheck.strong ? 40 : 25;
    const subBonus = rule.isSubscription ? 5 : 0;
    const score = titleScore + amountScore + proximityScore + subBonus;

    const isNearDeadline = daysFromDue >= -5 && daysFromDue <= 14;
    if (!best || score > best.score) {
      best = {
        rule,
        dueDate: rule.nextDueDate,
        daysFromDue,
        dueLabel: formatDueDeltaLabel(daysFromDue),
        isNearDeadline,
        score,
      };
    }
  }

  return best;
}

export interface DetectNewSubscriptionParams {
  merchant: string;
  notes?: string | null;
  categoryId?: string | null;
  txType: TransactionType;
  existingRules: readonly RecurringRule[];
}

/**
 * Recommends tracking a payment as a recurring subscription when it matches
 * a known subscription brand that isn't already tracked in `existingRules`.
 */
export function detectNewSubscriptionSuggestion(
  params: DetectNewSubscriptionParams,
): NewSubscriptionSuggestion | null {
  const { merchant, notes, categoryId, txType, existingRules } = params;
  if (txType !== 'expense') return null;

  const combinedText = [merchant, notes ?? ''].filter(Boolean).join(' ').trim();
  if (!combinedText) return null;

  const brand = matchSubscriptionBrand(combinedText);
  if (!brand) return null;

  const hasSubSignal =
    categoryId === 'cat_subscriptions' || SUBSCRIPTION_KEYWORD_RE.test(combinedText);

  if (AMBIGUOUS_SUBSCRIPTION_BRANDS.has(brand.label) && !hasSubSignal) {
    return null;
  }

  // Don't recommend creating a duplicate rule if user already tracks this brand
  const alreadyTracked = existingRules.some((rule) => {
    if (rule.deletedAt || rule.isPaused) return false;
    const ruleBrand = matchSubscriptionBrand(rule.title);
    if (ruleBrand && ruleBrand.label === brand.label) return true;
    return normalizeText(rule.title) === normalizeText(brand.label);
  });
  if (alreadyTracked) return null;

  const suggestedFrequency: RecurrenceFrequency = YEARLY_KEYWORD_RE.test(combinedText)
    ? 'yearly'
    : 'monthly';

  return {
    brandLabel: brand.label,
    suggestedTitle: brand.label,
    suggestedFrequency,
  };
}
