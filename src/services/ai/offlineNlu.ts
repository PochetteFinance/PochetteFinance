import type { Account, Category, DateRange, IouPerson, Transaction } from '@/types/domain';
import { getPeriodRange, getPreviousPeriodRange } from '@/utils/date';

const FINANCE_VOCABULARY: readonly string[] = [
  'spending',
  'spend',
  'spent',
  'expense',
  'expenses',
  'income',
  'earned',
  'earning',
  'salary',
  'budget',
  'budgets',
  'saving',
  'savings',
  'subscription',
  'subscriptions',
  'recurring',
  'merchant',
  'merchants',
  'category',
  'categories',
  'account',
  'accounts',
  'wallet',
  'wallets',
  'balance',
  'balances',
  'investment',
  'investments',
  'portfolio',
  'crypto',
  'bitcoin',
  'stocks',
  'vehicle',
  'vehicles',
  'maintenance',
  'insurance',
  'petrol',
  'compare',
  'comparison',
  'summary',
  'summarize',
  'overview',
  'biggest',
  'largest',
  'highest',
  'average',
  'weekday',
  'weekend',
  'shared',
  'split',
  'splits',
  'friend',
  'friends',
  'people',
  'owed',
  'owes',
  'reduce',
  'increase',
  'yesterday',
  'quarter',
  'monthly',
  'weekly',
  'yearly',
  'afford',
  'forecast',
];

const VOCAB_SET = new Set(FINANCE_VOCABULARY);

const MONTH_INDEX: Record<string, number> = {
  january: 0,
  jan: 0,
  february: 1,
  feb: 1,
  march: 2,
  mar: 2,
  april: 3,
  apr: 3,
  may: 4,
  june: 5,
  jun: 5,
  july: 6,
  jul: 6,
  august: 7,
  aug: 7,
  september: 8,
  sept: 8,
  sep: 8,
  october: 9,
  oct: 9,
  november: 10,
  nov: 10,
  december: 11,
  dec: 11,
};

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'this',
  'that',
  'what',
  'how',
  'much',
  'did',
  'have',
  'has',
  'are',
  'was',
  'were',
  'been',
  'about',
  'into',
  'your',
  'mine',
  'other',
  'misc',
  'more',
  'most',
  'spend',
  'spent',
  'spending',
  'expense',
  'expenses',
  'income',
  'money',
  'total',
  'month',
  'week',
  'year',
  'today',
  'yesterday',
  'last',
  'show',
  'tell',
]);

const CATEGORY_SYNONYMS: readonly { keywords: readonly string[]; categoryHints: readonly string[] }[] = [
  {
    keywords: ['coffee', 'cafe', 'restaurant', 'restaurants', 'lunch', 'dinner', 'breakfast', 'takeout', 'delivery', 'eat', 'eating', 'dining', 'food'],
    categoryHints: ['food', 'dining', 'restaurant', 'cafe', 'coffee'],
  },
  {
    keywords: ['grocery', 'groceries', 'supermarket', 'market'],
    categoryHints: ['grocer', 'supermarket', 'food'],
  },
  {
    keywords: ['rent', 'mortgage', 'housing', 'apartment', 'electricity', 'water', 'internet', 'wifi', 'utilities'],
    categoryHints: ['housing', 'rent', 'utilities', 'bills', 'home'],
  },
  {
    keywords: ['uber', 'taxi', 'bolt', 'bus', 'train', 'metro', 'commute', 'transport', 'transportation', 'parking'],
    categoryHints: ['transport', 'commute', 'transit', 'travel'],
  },
  {
    keywords: ['clothes', 'clothing', 'shoes', 'amazon', 'mall', 'shopping'],
    categoryHints: ['shopping', 'retail', 'apparel'],
  },
  {
    keywords: ['doctor', 'hospital', 'pharmacy', 'medicine', 'medical', 'dentist', 'gym', 'fitness', 'health'],
    categoryHints: ['health', 'medical', 'fitness', 'wellness'],
  },
  {
    keywords: ['movie', 'movies', 'cinema', 'concert', 'games', 'gaming', 'netflix', 'spotify', 'entertainment'],
    categoryHints: ['entertainment', 'subscriptions', 'leisure', 'fun'],
  },
  {
    keywords: ['flight', 'flights', 'hotel', 'vacation', 'trip', 'travel'],
    categoryHints: ['travel', 'vacation'],
  },
];

export function damerauLevenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  if (Math.abs(m - n) > 2) return 3;
  const d: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) d[i][0] = i;
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, d[i - 2][j - 2] + 1);
      }
      d[i][j] = val;
    }
  }
  return d[m][n];
}

/**
 * Normalizes punctuation/whitespace and corrects obvious typos against the core
 * financial vocabulary without altering numbers, tickers, or proper nouns.
 */
export function normalizeOfflineQuery(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[—–]/g, ' ')
    .replace(/\s+/g, ' ');

  const tokens = cleaned.split(' ');
  const corrected = tokens.map((token) => {
    const match = /^([^a-z0-9]*)([a-z]{5,})([^a-z0-9]*)$/.exec(token);
    if (!match) return token;
    const [, prefix, word, suffix] = match;
    if (VOCAB_SET.has(word) || STOP_WORDS.has(word) || word in MONTH_INDEX) {
      return token;
    }
    const maxDist = word.length >= 7 ? 2 : 1;
    let bestWord: string | null = null;
    let bestDist = maxDist + 1;
    for (const candidate of FINANCE_VOCABULARY) {
      if (Math.abs(candidate.length - word.length) > maxDist) continue;
      // Require same first letter or transposition of first two letters to avoid false positives
      const startsSimilar =
        candidate[0] === word[0] ||
        (candidate[0] === word[1] && candidate[1] === word[0]);
      if (!startsSimilar) continue;
      const dist = damerauLevenshtein(word, candidate);
      if (dist < bestDist) {
        bestDist = dist;
        bestWord = candidate;
      }
    }
    return bestWord ? `${prefix}${bestWord}${suffix}` : token;
  });

  return corrected.join(' ');
}

export interface ExtractedPeriod {
  range: DateRange;
  explicit: boolean;
}

export function extractPeriodFromQuery(q: string, now: Date): ExtractedPeriod {
  const thisMonth = getPeriodRange('month', 0, undefined, undefined, now);

  if (/\btoday\b/.test(q)) {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    return {
      explicit: true,
      range: {
        preset: 'custom',
        startIso: start.toISOString(),
        endIso: end.toISOString(),
        label: 'Today',
      },
    };
  }

  if (/\byesterday\b/.test(q)) {
    const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const start = new Date(y.getFullYear(), y.getMonth(), y.getDate(), 0, 0, 0, 0);
    const end = new Date(y.getFullYear(), y.getMonth(), y.getDate(), 23, 59, 59, 999);
    return {
      explicit: true,
      range: {
        preset: 'custom',
        startIso: start.toISOString(),
        endIso: end.toISOString(),
        label: 'Yesterday',
      },
    };
  }

  if (/\b(last|previous|past)\s+week\b/.test(q)) {
    return { explicit: true, range: getPeriodRange('week', -1, undefined, undefined, now) };
  }

  if (
    /\b(this\s+week|past\s+7\s+days|last\s+7\s+days|for\s+the\s+week|over\s+the\s+week)\b/.test(q) &&
    !/\b(weekday|weekend|weekly|day\s+of\s+(?:the\s+)?week|days\s+of\s+(?:the\s+)?week)\b/.test(q)
  ) {
    if (/\b(past|last)\s+7\s+days\b/.test(q)) {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 0, 0, 0, 0);
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      return {
        explicit: true,
        range: {
          preset: 'custom',
          startIso: start.toISOString(),
          endIso: end.toISOString(),
          label: 'Last 7 days',
        },
      };
    }
    return { explicit: true, range: getPeriodRange('week', 0, undefined, undefined, now) };
  }

  if (/\b(last|past)\s+30\s+days\b/.test(q)) {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29, 0, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    return {
      explicit: true,
      range: {
        preset: 'custom',
        startIso: start.toISOString(),
        endIso: end.toISOString(),
        label: 'Last 30 days',
      },
    };
  }

  if (/\b(last|previous|past)\s+month\b/.test(q)) {
    return { explicit: true, range: getPreviousPeriodRange(thisMonth) };
  }

  if (/\bthis\s+month\b/.test(q)) {
    return { explicit: true, range: thisMonth };
  }

  if (/\b(last|previous)\s+quarter\b/.test(q)) {
    return { explicit: true, range: getPeriodRange('quarter', -1, undefined, undefined, now) };
  }

  if (/\b(this\s+quarter|quarter)\b/.test(q)) {
    return { explicit: true, range: getPeriodRange('quarter', 0, undefined, undefined, now) };
  }

  if (/\b(last|previous)\s+year\b/.test(q)) {
    return { explicit: true, range: getPeriodRange('year', -1, undefined, undefined, now) };
  }

  if (/\b(this\s+year|ytd|year\s+to\s+date|\byear\b)\b/.test(q)) {
    return { explicit: true, range: getPeriodRange('year', 0, undefined, undefined, now) };
  }

  if (/\b(all\s+time|all-time|ever)\b/.test(q)) {
    return {
      explicit: true,
      range: {
        preset: 'custom',
        startIso: new Date(2000, 0, 1, 0, 0, 0, 0).toISOString(),
        endIso: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).toISOString(),
        label: 'All time',
      },
    };
  }

  // Explicit month name, e.g. "in May", "March 2026"
  const monthMatch =
    /\b(?:in\s+|for\s+|during\s+)?(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)(?:\s+(\d{4}))?\b/.exec(
      q,
    );
  if (monthMatch) {
    // Avoid false match on English modal "may" unless preceded by in/for/during or followed by a year
    const word = monthMatch[1];
    const hasYear = Boolean(monthMatch[2]);
    const hasPrep = /\b(?:in|for|during)\s+may\b/.test(q);
    if (word !== 'may' || hasYear || hasPrep) {
      const mIdx = MONTH_INDEX[word];
      const explicitYear = monthMatch[2] ? Number.parseInt(monthMatch[2], 10) : null;
      const year =
        explicitYear ?? (mIdx > now.getMonth() ? now.getFullYear() - 1 : now.getFullYear());
      const start = new Date(year, mIdx, 1, 0, 0, 0, 0);
      const end = new Date(year, mIdx + 1, 0, 23, 59, 59, 999);
      const label = start.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      return {
        explicit: true,
        range: {
          preset: 'custom',
          startIso: start.toISOString(),
          endIso: end.toISOString(),
          label,
        },
      };
    }
  }

  return { explicit: false, range: thisMonth };
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function findMatchingCategory(
  q: string,
  categories: readonly Category[],
): Category | null {
  const active = categories.filter((c) => c.deletedAt == null && !c.isArchived);
  if (active.length === 0) return null;

  // 1. Exact full category name match (longest first)
  const byLen = [...active].sort((a, b) => b.name.length - a.name.length);
  for (const cat of byLen) {
    const clean = cat.name.trim().toLowerCase();
    if (clean.length < 3) continue;
    if (new RegExp(`\\b${escapeRegExp(clean)}\\b`, 'i').test(q)) {
      return cat;
    }
  }

  // 2. Meaningful token inside category name (e.g. "food" matches "Food & Dining")
  const queryWords = q.split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  for (const cat of byLen) {
    const catTokens = cat.name
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
    for (const ct of catTokens) {
      if (queryWords.includes(ct)) {
        return cat;
      }
      if (ct.length >= 5) {
        for (const qw of queryWords) {
          if (qw.length >= 5 && qw[0] === ct[0] && damerauLevenshtein(qw, ct) <= 1) {
            return cat;
          }
        }
      }
    }
  }

  // 3. Synonym match (e.g. "coffee" or "restaurants" -> Food & Dining)
  for (const group of CATEGORY_SYNONYMS) {
    const hit = group.keywords.some((kw) => new RegExp(`\\b${escapeRegExp(kw)}\\b`, 'i').test(q));
    if (!hit) continue;
    for (const hint of group.categoryHints) {
      const matchedCat = active.find((c) => c.name.toLowerCase().includes(hint));
      if (matchedCat) return matchedCat;
    }
  }

  return null;
}

export function findMatchingMerchant(
  q: string,
  transactions: readonly Transaction[],
): string | null {
  const merchantNames = new Set<string>();
  for (const tx of transactions) {
    if (tx.deletedAt != null || tx.type !== 'expense') continue;
    const m = tx.merchant?.trim();
    if (m && m.length >= 3) merchantNames.add(m);
  }
  if (merchantNames.size === 0) return null;

  const sorted = Array.from(merchantNames).sort((a, b) => b.length - a.length);
  for (const merchant of sorted) {
    const lower = merchant.toLowerCase();
    if (STOP_WORDS.has(lower)) continue;
    if (new RegExp(`\\b${escapeRegExp(lower)}\\b`, 'i').test(q)) {
      return merchant;
    }
  }
  return null;
}

export function findMatchingPerson(
  q: string,
  people: readonly IouPerson[] | undefined,
): IouPerson | null {
  if (!people || people.length === 0) return null;
  const active = people
    .filter((p) => p.deletedAt == null && !p.isArchived && p.name.trim().length >= 2)
    .sort((a, b) => b.name.length - a.name.length);

  for (const person of active) {
    const lower = person.name.trim().toLowerCase();
    if (new RegExp(`\\b${escapeRegExp(lower)}\\b`, 'i').test(q)) {
      return person;
    }
    const first = lower.split(/\s+/)[0];
    if (first && first.length >= 3 && !STOP_WORDS.has(first)) {
      if (new RegExp(`\\b${escapeRegExp(first)}\\b`, 'i').test(q)) {
        return person;
      }
    }
  }
  return null;
}

export function findMatchingAccount(
  q: string,
  accounts: readonly Account[],
): Account | null {
  const active = accounts
    .filter((a) => a.deletedAt == null && !a.isArchived && a.name.trim().length >= 3)
    .sort((a, b) => b.name.length - a.name.length);
  for (const acc of active) {
    const lower = acc.name.trim().toLowerCase();
    if (new RegExp(`\\b${escapeRegExp(lower)}\\b`, 'i').test(q)) {
      return acc;
    }
  }
  return null;
}

/**
 * Resolves short conversational follow-ups like "what about last month?" or
 * "and this week?" by carrying forward the previous user question's subject.
 */
export function resolveFollowUpQuestion(
  normalizedQ: string,
  history?: readonly { role: 'user' | 'assistant'; content: string }[],
): string {
  if (!history || history.length === 0) return normalizedQ;
  const isShortFollowUp =
    normalizedQ.length <= 42 &&
    /^(what about|how about|and\b|for\b|in\b|during\b|last month|this week|last week|this year|last year|today|yesterday|by merchant|merchants\??)\b/.test(
      normalizedQ,
    );
  if (!isShortFollowUp) return normalizedQ;

  // Find the most recent substantive user message
  let prevUserQ: string | null = null;
  for (let i = history.length - 1; i >= 0; i--) {
    const turn = history[i];
    if (turn.role !== 'user') continue;
    const candidate = normalizeOfflineQuery(turn.content);
    if (candidate && candidate !== normalizedQ && candidate.length > 8) {
      prevUserQ = candidate;
      break;
    }
  }
  if (!prevUserQ) return normalizedQ;

  // Strip old time phrases from the prior question so the new period takes over cleanly
  const strippedPrior = prevUserQ
    .replace(
      /\b(today|yesterday|this week|last week|past week|this month|last month|previous month|past month|this quarter|last quarter|this year|last year|ytd|all time|past \d+ days|last \d+ days|(?:in|for|during)\s+(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)(?:\s+\d{4})?)\b/g,
      '',
    )
    .replace(/[?!.]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const strippedFollowUp = normalizedQ
    .replace(/^(what about|how about|and)\s+/i, '')
    .trim();

  if (!strippedPrior) return normalizedQ;
  return `${strippedPrior} ${strippedFollowUp}`.trim();
}
