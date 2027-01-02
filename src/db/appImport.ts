import type { Account, Category, Transaction, TransactionType } from '@/types/domain';
import { getCurrencyInfo } from '@/utils/currencies';
import { convertMinorAmount, resolveExchangeRate } from '@/utils/money';
import {
  buildDefaultCategories,
  createEmptySnapshot,
  getDatabase,
  type DatabaseRepository,
  type DatabaseSnapshot,
  type MergeResult,
} from './database';
import { recalculateAllAccountBalances } from './ledger';
import { sha256Hex } from './backup';
import { readWallet } from './walletImport';

// ============================================================================
// Supported App Import Presets & Types
// ============================================================================

export type ImportSourceId =
  | 'pochette_csv'
  | 'wallet_json'
  | 'wallet_csv'
  | 'money_manager_csv'
  | 'monefy_csv'
  | 'ynab_csv'
  | 'cashew_csv'
  | 'spendee_csv'
  | 'mint_bank_csv'
  | 'custom_csv';

export interface ImportAppPresetMeta {
  id: ImportSourceId;
  name: string;
  shortName: string;
  fileHint: string;
  exportTip: string;
}

export const SUPPORTED_IMPORT_APPS: readonly ImportAppPresetMeta[] = [
  {
    id: 'wallet_csv',
    name: 'Wallet by BudgetBakers',
    shortName: 'BudgetBakers',
    fileHint: 'CSV or JSON export',
    exportTip: 'In Wallet, go to Exports -> CSV (or JSON backup) and pick the file here.',
  },
  {
    id: 'money_manager_csv',
    name: 'Money Manager (Realbyte)',
    shortName: 'Money Manager',
    fileHint: 'CSV / Excel export',
    exportTip: 'In Money Manager, go to More -> Configuration -> Backup -> Export to CSV.',
  },
  {
    id: 'monefy_csv',
    name: 'Monefy',
    shortName: 'Monefy',
    fileHint: 'CSV export',
    exportTip: 'In Monefy, open Menu -> Export to file (CSV).',
  },
  {
    id: 'ynab_csv',
    name: 'YNAB',
    shortName: 'YNAB',
    fileHint: 'Register CSV',
    exportTip: 'In YNAB web, click your budget name -> Export Budget and pick the Register CSV.',
  },
  {
    id: 'cashew_csv',
    name: 'Cashew',
    shortName: 'Cashew',
    fileHint: 'CSV export',
    exportTip: 'In Cashew, go to Settings -> Export CSV.',
  },
  {
    id: 'spendee_csv',
    name: 'Spendee',
    shortName: 'Spendee',
    fileHint: 'CSV export',
    exportTip: 'In Spendee web or app, open your wallet -> Export transactions (CSV).',
  },
  {
    id: 'mint_bank_csv',
    name: 'Mint, Monarch & Bank CSV',
    shortName: 'Mint / Bank',
    fileHint: 'CSV export',
    exportTip: 'Export transactions as CSV from Mint, Monarch, Rocket Money, or your bank.',
  },
  {
    id: 'pochette_csv',
    name: 'Pochette CSV',
    shortName: 'Pochette CSV',
    fileHint: 'CSV export',
    exportTip: 'Re-import any CSV previously exported from Pochette.',
  },
  {
    id: 'custom_csv',
    name: 'Any Other App (CSV)',
    shortName: 'Custom CSV',
    fileHint: 'Map your columns',
    exportTip: 'Pick any CSV or TSV file and match Date, Amount, Category, and Account columns.',
  },
] as const;

export interface CsvColumnMapping {
  date: number | null;
  time: number | null;
  amount: number | null;
  inflow: number | null;
  outflow: number | null;
  type: number | null;
  merchant: number | null;
  notes: number | null;
  category: number | null;
  account: number | null;
  toAccount: number | null;
  currency: number | null;
  tags: number | null;
  transferFlag: number | null;
}

export interface CsvImportOptions {
  sourceOverride?: ImportSourceId;
  mappingOverride?: Partial<CsvColumnMapping>;
  defaultCurrency?: string;
  defaultAccountName?: string;
  /** When true, positive amounts in a single-column Amount field are treated as expenses (common in some credit card statements). */
  invertAmountSign?: boolean;
  /** Disambiguates slash dates like 01/02/2026 when no row in the file has a day > 12. */
  dateOrderOverride?: 'auto' | 'MDY' | 'DMY';
}

export interface SkippedImportRow {
  rowNumber: number;
  reason: string;
}

export interface AppImportSampleRow {
  date: string;
  type: TransactionType;
  merchant: string;
  amountMinor: number;
  currencyCode: string;
  accountName: string;
  categoryName: string | null;
}

export interface AppImportPreviewResult {
  valid: boolean;
  sourceId: ImportSourceId;
  sourceName: string;
  isJson: boolean;
  headers: string[];
  delimiter: string;
  mapping: CsvColumnMapping;
  totalRowsRead: number;
  skippedRows: SkippedImportRow[];
  duplicateTransactionCount: number;
  newAccountsCount: number;
  matchedAccountsCount: number;
  newCategoriesCount: number;
  dateRange: { earliest: string | null; latest: string | null };
  sampleTransactions: AppImportSampleRow[];
  warnings: string[];
  errors: string[];
  snapshot: DatabaseSnapshot | null;
}

export interface AppImportCommitResult {
  ok: boolean;
  sourceName: string;
  importedTransactions: number;
  importedAccounts: number;
  importedCategories: number;
  skippedDuplicates: number;
  mergeResult?: MergeResult;
  error?: string;
}

// ============================================================================
// Delimiter Detection & RFC-4180 CSV/TSV Parser
// ============================================================================

export function detectCsvDelimiter(rawText: string): string {
  const clean = rawText.replace(/^\uFEFF/, '');
  // Inspect first non-empty line outside quotes
  let firstLine = '';
  let inQuotes = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '"') inQuotes = !inQuotes;
    if (!inQuotes && (ch === '\n' || ch === '\r')) {
      if (firstLine.trim().length > 0) break;
      continue;
    }
    firstLine += ch;
  }

  const candidates = [',', ';', '\t'] as const;
  let best = ',';
  let bestCount = -1;
  for (const delim of candidates) {
    let count = 0;
    let q = false;
    for (let i = 0; i < firstLine.length; i++) {
      const ch = firstLine[i];
      if (ch === '"') q = !q;
      else if (!q && ch === delim) count++;
    }
    if (count > bestCount) {
      bestCount = count;
      best = delim;
    }
  }
  return bestCount > 0 ? best : ',';
}

export function parseDelimitedTable(rawText: string, delimiter?: string): {
  delimiter: string;
  headers: string[];
  rows: string[][];
} {
  const clean = rawText.replace(/^\uFEFF/, '');
  const delim = delimiter ?? detectCsvDelimiter(clean);
  const parsedRows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          currentCell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      currentRow.push(currentCell);
      currentCell = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i++;
      currentRow.push(currentCell);
      if (currentRow.some((c) => c.trim().length > 0)) {
        parsedRows.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
    } else if (ch === '\n') {
      currentRow.push(currentCell);
      if (currentRow.some((c) => c.trim().length > 0)) {
        parsedRows.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell);
    if (currentRow.some((c) => c.trim().length > 0)) {
      parsedRows.push(currentRow);
    }
  }

  if (parsedRows.length === 0) {
    return { delimiter: delim, headers: [], rows: [] };
  }

  const headers = parsedRows[0].map((h) => h.trim());
  const rows = parsedRows.slice(1);
  return { delimiter: delim, headers, rows };
}

// ============================================================================
// Header Normalization, Preset Detection & Column Auto-Mapping
// ============================================================================

function normHeader(h: string): string {
  return h
    .toLowerCase()
    .replace(/^\uFEFF/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function emptyMapping(): CsvColumnMapping {
  return {
    date: null,
    time: null,
    amount: null,
    inflow: null,
    outflow: null,
    type: null,
    merchant: null,
    notes: null,
    category: null,
    account: null,
    toAccount: null,
    currency: null,
    tags: null,
    transferFlag: null,
  };
}

function findCol(normHeaders: string[], exact: readonly string[], partial?: readonly string[]): number | null {
  for (const name of exact) {
    const idx = normHeaders.indexOf(name);
    if (idx !== -1) return idx;
  }
  if (partial) {
    for (const frag of partial) {
      const idx = normHeaders.findIndex((h) => h.includes(frag));
      if (idx !== -1) return idx;
    }
  }
  return null;
}

export function detectCsvPresetAndMapping(headers: string[]): {
  sourceId: ImportSourceId;
  sourceName: string;
  mapping: CsvColumnMapping;
} {
  const nh = headers.map(normHeader);
  const has = (...names: string[]) => names.every((n) => nh.includes(n));

  // 1. Pochette CSV export
  if (has('date', 'type', 'merchant', 'amount', 'currency', 'account', 'to account')) {
    return {
      sourceId: 'pochette_csv',
      sourceName: 'Pochette CSV',
      mapping: {
        date: findCol(nh, ['date']),
        time: findCol(nh, ['time']),
        amount: findCol(nh, ['amount']),
        inflow: null,
        outflow: null,
        type: findCol(nh, ['type']),
        merchant: findCol(nh, ['merchant']),
        notes: findCol(nh, ['notes']),
        category: findCol(nh, ['category']),
        account: findCol(nh, ['account']),
        toAccount: findCol(nh, ['to account']),
        currency: findCol(nh, ['currency']),
        tags: findCol(nh, ['tags']),
        transferFlag: null,
      },
    };
  }

  // 2. BudgetBakers Wallet CSV
  if (
    has('account', 'category', 'currency', 'amount', 'date') &&
    (nh.includes('ref currency amount') || nh.includes('payment type') || nh.includes('transfer'))
  ) {
    return {
      sourceId: 'wallet_csv',
      sourceName: 'Wallet by BudgetBakers (CSV)',
      mapping: {
        date: findCol(nh, ['date']),
        time: null,
        amount: findCol(nh, ['amount']),
        inflow: null,
        outflow: null,
        type: findCol(nh, ['type']),
        merchant: findCol(nh, ['payee', 'note']),
        notes: findCol(nh, ['note', 'notes']),
        category: findCol(nh, ['category']),
        account: findCol(nh, ['account']),
        toAccount: null,
        currency: findCol(nh, ['currency']),
        tags: findCol(nh, ['labels', 'tags']),
        transferFlag: findCol(nh, ['transfer']),
      },
    };
  }

  // 3. YNAB Register CSV
  if (has('account', 'date', 'payee', 'outflow', 'inflow')) {
    return {
      sourceId: 'ynab_csv',
      sourceName: 'YNAB',
      mapping: {
        date: findCol(nh, ['date']),
        time: null,
        amount: null,
        inflow: findCol(nh, ['inflow']),
        outflow: findCol(nh, ['outflow']),
        type: null,
        merchant: findCol(nh, ['payee']),
        notes: findCol(nh, ['memo']),
        category: findCol(nh, ['category', 'category group category']),
        account: findCol(nh, ['account']),
        toAccount: null,
        currency: findCol(nh, ['currency']),
        tags: findCol(nh, ['flag']),
        transferFlag: null,
      },
    };
  }

  // 4. Money Manager (Realbyte) CSV/TSV
  if (
    has('date', 'account', 'category', 'amount') &&
    (nh.includes('income expense') || nh.includes('subcategory'))
  ) {
    return {
      sourceId: 'money_manager_csv',
      sourceName: 'Money Manager',
      mapping: {
        date: findCol(nh, ['date', 'period']),
        time: null,
        amount: findCol(nh, ['amount', 'eur', 'usd']),
        inflow: null,
        outflow: null,
        type: findCol(nh, ['income expense', 'type']),
        merchant: findCol(nh, ['note', 'description']),
        notes: findCol(nh, ['description', 'note']),
        category: findCol(nh, ['category']),
        account: findCol(nh, ['account']),
        toAccount: null,
        currency: findCol(nh, ['currency']),
        tags: null,
        transferFlag: null,
      },
    };
  }

  // 5. Monefy CSV
  if (has('date', 'account', 'category', 'amount', 'currency', 'converted amount')) {
    return {
      sourceId: 'monefy_csv',
      sourceName: 'Monefy',
      mapping: {
        date: findCol(nh, ['date']),
        time: null,
        amount: findCol(nh, ['amount']),
        inflow: null,
        outflow: null,
        type: null,
        merchant: findCol(nh, ['description']),
        notes: findCol(nh, ['description']),
        category: findCol(nh, ['category']),
        account: findCol(nh, ['account']),
        toAccount: null,
        currency: findCol(nh, ['currency']),
        tags: null,
        transferFlag: null,
      },
    };
  }

  // 6. Cashew CSV
  if (has('account', 'amount', 'currency', 'title', 'date', 'income') && nh.includes('category name')) {
    return {
      sourceId: 'cashew_csv',
      sourceName: 'Cashew',
      mapping: {
        date: findCol(nh, ['date']),
        time: null,
        amount: findCol(nh, ['amount']),
        inflow: null,
        outflow: null,
        type: findCol(nh, ['income', 'type']),
        merchant: findCol(nh, ['title']),
        notes: findCol(nh, ['note']),
        category: findCol(nh, ['category name']),
        account: findCol(nh, ['account']),
        toAccount: null,
        currency: findCol(nh, ['currency']),
        tags: null,
        transferFlag: null,
      },
    };
  }

  // 7. Spendee CSV
  if (has('date', 'wallet', 'type', 'amount') && (nh.includes('category name') || nh.includes('labels'))) {
    return {
      sourceId: 'spendee_csv',
      sourceName: 'Spendee',
      mapping: {
        date: findCol(nh, ['date']),
        time: null,
        amount: findCol(nh, ['amount']),
        inflow: null,
        outflow: null,
        type: findCol(nh, ['type']),
        merchant: findCol(nh, ['note', 'description']),
        notes: findCol(nh, ['note', 'description']),
        category: findCol(nh, ['category name', 'category']),
        account: findCol(nh, ['wallet']),
        toAccount: null,
        currency: findCol(nh, ['currency']),
        tags: findCol(nh, ['labels', 'tags']),
        transferFlag: null,
      },
    };
  }

  // 8. Mint / Monarch / Rocket Money / Standard Bank CSV
  if (
    (has('date', 'description', 'amount') && (nh.includes('transaction type') || nh.includes('account name') || nh.includes('original description'))) ||
    (has('date', 'merchant', 'category', 'account', 'amount'))
  ) {
    return {
      sourceId: 'mint_bank_csv',
      sourceName: 'Mint / Monarch / Bank CSV',
      mapping: {
        date: findCol(nh, ['date', 'transaction date', 'posted date']),
        time: null,
        amount: findCol(nh, ['amount']),
        inflow: findCol(nh, ['credit', 'inflow', 'deposit']),
        outflow: findCol(nh, ['debit', 'outflow', 'withdrawal']),
        type: findCol(nh, ['transaction type', 'type']),
        merchant: findCol(nh, ['merchant', 'description', 'payee', 'original description', 'name']),
        notes: findCol(nh, ['notes', 'memo', 'original description']),
        category: findCol(nh, ['category']),
        account: findCol(nh, ['account name', 'account', 'wallet']),
        toAccount: null,
        currency: findCol(nh, ['currency']),
        tags: findCol(nh, ['labels', 'tags']),
        transferFlag: null,
      },
    };
  }

  // 9. Smart Generic CSV Column Guesser
  const mapping = emptyMapping();
  mapping.date = findCol(
    nh,
    ['date', 'transaction date', 'posted date', 'booking date', 'datetime', 'timestamp', 'time'],
    ['date'],
  );
  mapping.time = findCol(nh, ['time', 'transaction time']);
  mapping.inflow = findCol(nh, ['inflow', 'credit', 'deposit', 'income', 'money in'], ['credit', 'inflow']);
  mapping.outflow = findCol(nh, ['outflow', 'debit', 'withdrawal', 'expense', 'money out'], ['debit', 'outflow']);
  if (mapping.inflow === null && mapping.outflow === null) {
    mapping.amount = findCol(
      nh,
      ['amount', 'value', 'sum', 'total', 'price', 'transaction amount'],
      ['amount', 'value'],
    );
  }
  mapping.type = findCol(nh, ['type', 'transaction type', 'income expense', 'direction', 'kind'], ['type']);
  mapping.merchant = findCol(
    nh,
    ['merchant', 'payee', 'description', 'title', 'name', 'counterparty', 'store', 'vendor'],
    ['merchant', 'payee', 'desc', 'title'],
  );
  mapping.notes = findCol(nh, ['notes', 'note', 'memo', 'comment', 'details'], ['note', 'memo']);
  mapping.category = findCol(nh, ['category', 'category name', 'group'], ['categor']);
  mapping.account = findCol(nh, ['account', 'account name', 'wallet', 'card', 'bank'], ['account', 'wallet']);
  mapping.toAccount = findCol(nh, ['to account', 'destination account', 'destination'], ['to account']);
  mapping.currency = findCol(nh, ['currency', 'currency code', 'ccy'], ['currenc']);
  mapping.tags = findCol(nh, ['tags', 'labels', 'tag'], ['tag', 'label']);

  return {
    sourceId: 'custom_csv',
    sourceName: 'Custom CSV',
    mapping,
  };
}

// ============================================================================
// Robust Number, Date, Currency & Category Parsing
// ============================================================================

/**
 * Parses monetary numbers from US (`1,234.56`), European (`1.234,56`),
 * accounting negative (`($45.00)`), or currency-prefixed (`€ 12,50`, `USD -19.99`) formats.
 */
export function parseFlexibleAmountMajor(raw: string | undefined | null): number | null {
  if (raw == null) return null;
  let str = String(raw).trim();
  if (!str) return null;

  let negative = false;
  if (str.startsWith('(') && str.endsWith(')')) {
    negative = true;
    str = str.slice(1, -1).trim();
  }
  // Remove currency symbols, letters, and whitespace/NBSP
  str = str.replace(/[\u00A0\u202F\s]/g, '');
  // Strip leading non-numeric currency codes/symbols (e.g., $, €, £, USD, LBP, L.L.) while preserving minus sign
  const leadingPrefix = str.match(/^([^0-9.,]*)/)?.[1] ?? '';
  if (leadingPrefix.includes('-')) {
    negative = !negative;
  }
  str = str.slice(leadingPrefix.length);
  const trailingSuffix = str.match(/([^0-9.,]*)$/)?.[1] ?? '';
  if (trailingSuffix.includes('-')) {
    negative = !negative;
  }
  str = str.slice(0, str.length - trailingSuffix.length);
  if (!str) return null;

  const lastDot = str.lastIndexOf('.');
  const lastComma = str.lastIndexOf(',');

  if (lastDot !== -1 && lastComma !== -1) {
    if (lastComma > lastDot) {
      // European: 1.234,56
      str = str.replace(/\./g, '').replace(',', '.');
    } else {
      // US: 1,234.56
      str = str.replace(/,/g, '');
    }
  } else if (lastComma !== -1) {
    const after = str.slice(lastComma + 1);
    // If exactly 1 or 2 digits after single comma (e.g. 12,50 or 12,5), treat as decimal separator
    const commaCount = (str.match(/,/g) ?? []).length;
    if (commaCount === 1 && after.length >= 1 && after.length <= 2) {
      str = str.replace(',', '.');
    } else {
      str = str.replace(/,/g, '');
    }
  } else if (lastDot !== -1) {
    const dotCount = (str.match(/\./g) ?? []).length;
    if (dotCount > 1) {
      // Multiple dots = thousands separator (e.g. 1.000.000)
      str = str.replace(/\./g, '');
    }
  }

  if (!/^\d+(?:\.\d+)?$/.test(str)) return null;
  const num = Number(str);
  if (!Number.isFinite(num)) return null;
  return negative ? -num : num;
}

export function majorToMinor(major: number, currencyCode: string): number {
  const { minorUnitDigits } = getCurrencyInfo(currencyCode);
  const factor = Math.pow(10, minorUnitDigits);
  return Math.round(Math.abs(major) * factor);
}

type SlashDateOrder = 'MDY' | 'DMY';

function inferSlashDateOrder(
  rows: string[][],
  dateCol: number | null,
): { order: SlashDateOrder; ambiguous: boolean } {
  if (dateCol === null) return { order: 'MDY', ambiguous: false };
  let dmyVotes = 0;
  let mdyVotes = 0;
  let slashCount = 0;
  for (let i = 0; i < Math.min(rows.length, 500); i++) {
    const val = (rows[i][dateCol] ?? '').trim();
    const m = val.match(/^(\d{1,2})([/ -])(\d{1,2})\2(\d{2,4})/);
    if (!m) continue;
    slashCount++;
    const first = Number(m[1]);
    const second = Number(m[2]);
    if (first > 12 && second <= 12) dmyVotes++;
    else if (second > 12 && first <= 12) mdyVotes++;
  }
  const ambiguous = slashCount > 0 && dmyVotes === 0 && mdyVotes === 0;
  return { order: dmyVotes > mdyVotes ? 'DMY' : 'MDY', ambiguous };
}

export function parseFlexibleDateIso(
  rawDate: string | undefined | null,
  rawTime?: string | null,
  slashOrder: SlashDateOrder = 'MDY',
): string | null {
  if (!rawDate) return null;
  const trimmed = rawDate.trim();
  if (!trimmed) return null;

  // 1. ISO-like: YYYY-MM-DD or YYYY/MM/DD with optional time
  const isoMatch = trimmed.match(
    /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?/,
  );
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    let hour = isoMatch[4] ? Number(isoMatch[4]) : 12;
    let minute = isoMatch[5] ? Number(isoMatch[5]) : 0;
    let second = isoMatch[6] ? Number(isoMatch[6]) : 0;

    if (!isoMatch[4] && rawTime) {
      const tm = rawTime.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
      if (tm) {
        hour = Number(tm[1]);
        minute = Number(tm[2]);
        second = tm[3] ? Number(tm[3]) : 0;
      }
    }
    const d = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
    if (
      Number.isFinite(d.getTime()) &&
      d.getUTCFullYear() === year &&
      d.getUTCMonth() === month - 1 &&
      d.getUTCDate() === day
    ) {
      return d.toISOString();
    }
    return null;
  }

  // 2. DD/MM/YYYY or MM/DD/YYYY or DD.MM.YYYY (dots default to DMY)
  const slashMatch = trimmed.match(
    /^(\d{1,2})([/.-])(\d{1,2})\2(\d{2,4})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?/,
  );
  if (slashMatch) {
    const a = Number(slashMatch[1]);
    const sep = slashMatch[2];
    const b = Number(slashMatch[3]);
    let year = Number(slashMatch[4]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;

    const effectiveOrder: SlashDateOrder =
      sep === '.'
        ? 'DMY'
        : a > 12
          ? 'DMY'
          : b > 12
            ? 'MDY'
            : slashOrder;
    const day = effectiveOrder === 'DMY' ? a : b;
    const month = effectiveOrder === 'DMY' ? b : a;
    const hour = slashMatch[5] ? Number(slashMatch[5]) : 12;
    const minute = slashMatch[6] ? Number(slashMatch[6]) : 0;
    const second = slashMatch[7] ? Number(slashMatch[7]) : 0;

    const d = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
    if (
      Number.isFinite(d.getTime()) &&
      d.getUTCFullYear() === year &&
      d.getUTCMonth() === month - 1 &&
      d.getUTCDate() === day
    ) {
      return d.toISOString();
    }
    return null;
  }

  // 3. Native JS Date fallback (e.g., "Jan 15, 2026" or full ISO with TZ)
  const fallback = new Date(trimmed);
  if (Number.isFinite(fallback.getTime())) {
    return fallback.toISOString();
  }
  return null;
}

function normalizeCurrency(raw: string | undefined | null, fallback: string): string {
  const clean = (raw ?? '').trim().toUpperCase();
  if (/^[A-Z]{3}$/.test(clean)) return clean;
  if (clean === '$' || clean === 'US$') return 'USD';
  if (clean === '€') return 'EUR';
  if (clean === '£') return 'GBP';
  if (clean === '¥') return 'JPY';
  if (clean === 'L.L.' || clean === 'LL' || clean === 'LBP') return 'LBP';
  return fallback.toUpperCase();
}

// ============================================================================
// Smart Category Mapping to Pochette's Built-in Categories
// ============================================================================

const CATEGORY_SYNONYMS: readonly { keywords: readonly string[]; categoryId: string }[] = [
  { keywords: ['grocer', 'supermarket', 'market', 'produce'], categoryId: 'cat_groceries' },
  { keywords: ['restaurant', 'dining', 'eating out', 'fast food', 'takeout', 'food & drink', 'food and drink', 'food', 'lunch', 'dinner'], categoryId: 'cat_restaurants' },
  { keywords: ['coffee', 'cafe', 'café', 'tea', 'drinks', 'bar'], categoryId: 'cat_coffee' },
  { keywords: ['fuel', 'gas', 'petrol', 'gasoline', 'diesel', 'ev charging'], categoryId: 'cat_fuel' },
  { keywords: ['car maintenance', 'auto maintenance', 'car repair', 'mechanic', 'oil change', 'service'], categoryId: 'cat_car_maint' },
  { keywords: ['car insurance', 'auto insurance'], categoryId: 'cat_car_ins' },
  { keywords: ['parking', 'toll'], categoryId: 'cat_parking' },
  { keywords: ['transport', 'taxi', 'uber', 'lyft', 'transit', 'bus', 'train', 'metro', 'commute'], categoryId: 'cat_transport' },
  { keywords: ['shopping', 'retail', 'amazon', 'department'], categoryId: 'cat_shopping' },
  { keywords: ['cloth', 'apparel', 'shoes', 'fashion'], categoryId: 'cat_clothing' },
  { keywords: ['utilit', 'electric', 'water', 'bill', 'heating'], categoryId: 'cat_utilities' },
  { keywords: ['phone', 'internet', 'mobile', 'telecom', 'wifi', 'cellular'], categoryId: 'cat_telecom' },
  { keywords: ['subscription', 'streaming', 'netflix', 'spotify', 'software', 'membership'], categoryId: 'cat_subscriptions' },
  { keywords: ['entertain', 'movie', 'cinema', 'game', 'concert', 'hobby', 'leisure'], categoryId: 'cat_entertainment' },
  { keywords: ['health', 'medical', 'doctor', 'pharmacy', 'dental', 'hospital', 'medicine'], categoryId: 'cat_health' },
  { keywords: ['gym', 'fitness', 'sport', 'workout'], categoryId: 'cat_fitness' },
  { keywords: ['education', 'university', 'tuition', 'school', 'books', 'course'], categoryId: 'cat_education' },
  { keywords: ['housing', 'rent', 'mortgage', 'apartment', 'home maintenance'], categoryId: 'cat_housing' },
  { keywords: ['furniture', 'home goods', 'household', 'decor'], categoryId: 'cat_home_goods' },
  { keywords: ['travel', 'flight', 'hotel', 'vacation', 'airbnb', 'trip'], categoryId: 'cat_travel' },
  { keywords: ['gift', 'present'], categoryId: 'cat_gifts' },
  { keywords: ['personal care', 'haircut', 'salon', 'beauty', 'cosmetic', 'spa'], categoryId: 'cat_personal' },
  { keywords: ['pet', 'vet', 'animal', 'dog', 'cat'], categoryId: 'cat_pets' },
  { keywords: ['electronic', 'tech', 'gadget', 'computer', 'hardware'], categoryId: 'cat_electronics' },
  { keywords: ['charity', 'donation', 'giving'], categoryId: 'cat_charity' },
  { keywords: ['tax', 'fee', 'bank fee', 'interest charge', 'fine'], categoryId: 'cat_taxes' },
  // Income
  { keywords: ['salary', 'paycheck', 'wage', 'payroll'], categoryId: 'cat_salary' },
  { keywords: ['freelance', 'consulting', 'side hustle', 'contract'], categoryId: 'cat_freelance' },
  { keywords: ['bonus', 'commission', 'tip'], categoryId: 'cat_bonuses' },
  { keywords: ['dividend', 'investment', 'interest income', 'capital gain'], categoryId: 'cat_investments_income' },
  { keywords: ['refund', 'cashback', 'reimbursement', 'rebate'], categoryId: 'cat_refunds' },
];

function matchCategoryToExisting(
  rawName: string,
  kind: 'expense' | 'income',
  available: readonly Category[],
): Category | null {
  const clean = rawName.trim();
  if (!clean) return null;
  const lower = clean.toLowerCase();

  // 1. Exact case-insensitive match with same kind
  const exact = available.find(
    (c) => !c.deletedAt && c.kind === kind && c.name.toLowerCase() === lower,
  );
  if (exact) return exact;

  // 2. If hierarchical like "Food: Groceries" or "Bills / Utilities", try the leaf segment too
  const leaf = clean.split(/[:/>]/).pop()?.trim().toLowerCase() ?? lower;
  if (leaf !== lower) {
    const leafExact = available.find(
      (c) => !c.deletedAt && c.kind === kind && c.name.toLowerCase() === leaf,
    );
    if (leafExact) return leafExact;
  }

  // 3. Synonym map to built-in Pochette categories
  for (const rule of CATEGORY_SYNONYMS) {
    if (rule.keywords.some((kw) => lower.includes(kw) || leaf.includes(kw))) {
      const target = available.find(
        (c) => !c.deletedAt && c.id === rule.categoryId && c.kind === kind,
      );
      if (target) return target;
    }
  }
  return null;
}

// ============================================================================
// Main Preview & Commit Pipeline
// ============================================================================

interface IntermediateRow {
  rowNumber: number;
  occurredAt: string;
  type: TransactionType;
  amountMinor: number;
  currencyCode: string;
  accountName: string;
  toAccountName: string | null;
  categoryName: string | null;
  merchant: string;
  notes: string | null;
  tags: string[];
  isTransferHint: boolean;
  rawDirection: 'in' | 'out' | 'neutral';
}

function classifyTypeAndAmount(params: {
  sourceId: ImportSourceId;
  rawAmount: string | undefined;
  rawInflow: string | undefined;
  rawOutflow: string | undefined;
  rawType: string | undefined;
  rawTransfer: string | undefined;
  rawMerchant: string;
  currencyCode: string;
  invertAmountSign: boolean;
}): {
  type: TransactionType;
  amountMinor: number;
  isTransferHint: boolean;
  rawDirection: 'in' | 'out' | 'neutral';
  ynabTransferTarget: string | null;
} | null {
  const {
    sourceId,
    rawAmount,
    rawInflow,
    rawOutflow,
    rawType,
    rawTransfer,
    rawMerchant,
    currencyCode,
    invertAmountSign,
  } = params;

  const typeStr = (rawType ?? '').trim().toLowerCase();
  const transferStr = (rawTransfer ?? '').trim().toLowerCase();
  let isTransferHint =
    transferStr === 'true' ||
    transferStr === '1' ||
    transferStr === 'yes' ||
    typeStr.includes('transfer');

  // YNAB encodes transfers as "Transfer : Savings Account" in Payee
  let ynabTransferTarget: string | null = null;
  if (sourceId === 'ynab_csv' || /^transfer\s*:/i.test(rawMerchant)) {
    const m = rawMerchant.match(/^transfer\s*:\s*(.+)$/i);
    if (m) {
      isTransferHint = true;
      ynabTransferTarget = m[1].trim();
    }
  }

  let signedMajor: number | null = null;
  if (rawInflow !== undefined || rawOutflow !== undefined) {
    const inf = parseFlexibleAmountMajor(rawInflow) ?? 0;
    const out = parseFlexibleAmountMajor(rawOutflow) ?? 0;
    if (inf === 0 && out === 0) return null;
    signedMajor = Math.abs(inf) > 0 ? Math.abs(inf) : -Math.abs(out);
  } else {
    const parsed = parseFlexibleAmountMajor(rawAmount);
    if (parsed === null || parsed === 0) return null;
    signedMajor = invertAmountSign ? -parsed : parsed;
  }

  const amountMinor = majorToMinor(signedMajor, currencyCode);
  if (amountMinor <= 0 || !Number.isSafeInteger(amountMinor)) return null;

  // Determine direction & TransactionType
  let type: TransactionType;
  let rawDirection: 'in' | 'out' | 'neutral';

  if (typeStr === 'adjustment') {
    type = 'adjustment';
    rawDirection = signedMajor >= 0 ? 'in' : 'out';
  } else if (typeStr === 'transfer') {
    type = 'transfer';
    rawDirection = signedMajor >= 0 ? 'in' : 'out';
  } else if (
    typeStr === 'income' ||
    typeStr === 'credit' ||
    typeStr === 'inflow' ||
    typeStr === 'deposit' ||
    typeStr === 'true' // Cashew `income = true`
  ) {
    type = 'income';
    rawDirection = 'in';
  } else if (
    typeStr === 'expense' ||
    typeStr === 'expenses' ||
    typeStr === 'debit' ||
    typeStr === 'outflow' ||
    typeStr === 'withdrawal' ||
    typeStr === 'false' // Cashew `income = false`
  ) {
    type = 'expense';
    rawDirection = 'out';
  } else if (typeStr.includes('transfer-out') || typeStr.includes('transfer out')) {
    type = 'expense';
    isTransferHint = true;
    rawDirection = 'out';
  } else if (typeStr.includes('transfer-in') || typeStr.includes('transfer in')) {
    type = 'income';
    isTransferHint = true;
    rawDirection = 'in';
  } else {
    // Rely on sign of amount
    type = signedMajor > 0 ? 'income' : 'expense';
    rawDirection = signedMajor > 0 ? 'in' : 'out';
  }

  return { type, amountMinor, isTransferHint, rawDirection, ynabTransferTarget };
}

function deterministicId(prefix: string, seed: string): string {
  return `${prefix}_${sha256Hex(seed).slice(0, 16)}`;
}

export function previewAppImport(
  rawText: string,
  existingSnapshot?: DatabaseSnapshot,
  options?: CsvImportOptions,
): AppImportPreviewResult {
  const baseCurrency = (options?.defaultCurrency ?? existingSnapshot?.settings.baseCurrency ?? 'USD').toUpperCase();
  const defaultAccountName = (options?.defaultAccountName ?? 'Imported Account').trim() || 'Imported Account';
  const nowIso = new Date().toISOString();

  const fail = (errors: string[], partial?: Partial<AppImportPreviewResult>): AppImportPreviewResult => ({
    valid: false,
    sourceId: 'custom_csv',
    sourceName: 'Unknown File',
    isJson: false,
    headers: [],
    delimiter: ',',
    mapping: emptyMapping(),
    totalRowsRead: 0,
    skippedRows: [],
    duplicateTransactionCount: 0,
    newAccountsCount: 0,
    matchedAccountsCount: 0,
    newCategoriesCount: 0,
    dateRange: { earliest: null, latest: null },
    sampleTransactions: [],
    warnings: [],
    errors,
    snapshot: null,
    ...partial,
  });

  if (!rawText || !rawText.trim()) {
    return fail(['The selected file is empty.']);
  }

  const trimmed = rawText.replace(/^\uFEFF/, '').trim();

  // Check if JSON (BudgetBakers Wallet JSON export)
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      return fail(['File starts like JSON but could not be parsed.']);
    }

    if (parsed && typeof parsed === 'object' && parsed.source === 'Wallet by BudgetBakers') {
      try {
        const res = readWallet(parsed, existingSnapshot);
        const activeTxs = res.snapshot.transactions.filter((t) => !t.deletedAt);
        const existingTxIds = new Set((existingSnapshot?.transactions ?? []).map((t) => t.id));
        const dupCount = activeTxs.filter((t) => existingTxIds.has(t.id)).length;
        const accountNameById = new Map(res.snapshot.accounts.map((a) => [a.id, a.name]));
        const categoryNameById = new Map(res.snapshot.categories.map((c) => [c.id, c.name]));

        let earliest: string | null = null;
        let latest: string | null = null;
        for (const tx of activeTxs) {
          if (!earliest || tx.occurredAt < earliest) earliest = tx.occurredAt;
          if (!latest || tx.occurredAt > latest) latest = tx.occurredAt;
        }

        return {
          valid: true,
          sourceId: 'wallet_json',
          sourceName: 'Wallet by BudgetBakers (JSON)',
          isJson: true,
          headers: [],
          delimiter: ',',
          mapping: emptyMapping(),
          totalRowsRead: activeTxs.length,
          skippedRows: [],
          duplicateTransactionCount: dupCount,
          newAccountsCount: res.snapshot.accounts.length,
          matchedAccountsCount: 0,
          newCategoriesCount: res.snapshot.categories.length,
          dateRange: { earliest, latest },
          sampleTransactions: activeTxs.slice(0, 4).map((t) => ({
            date: t.occurredAt.slice(0, 10),
            type: t.type,
            merchant: t.merchant,
            amountMinor: t.amountMinor,
            currencyCode: t.currencyCode,
            accountName: accountNameById.get(t.accountId) ?? 'Wallet',
            categoryName: t.categoryId ? (categoryNameById.get(t.categoryId) ?? null) : null,
          })),
          warnings: res.warnings,
          errors: [],
          snapshot: res.snapshot,
        };
      } catch (err) {
        return fail([err instanceof Error ? err.message : 'Invalid Wallet JSON export.'], {
          sourceId: 'wallet_json',
          sourceName: 'Wallet by BudgetBakers (JSON)',
          isJson: true,
        });
      }
    }

    if (parsed && typeof parsed === 'object' && parsed.app === 'mizan') {
      return fail([
        'This is a Pochette JSON backup archive. Restore it using the "Pochette Backup" option in Backup & Export.',
      ]);
    }

    return fail([
      'Unsupported JSON format. Export your transactions as CSV from your app, or use a BudgetBakers Wallet JSON export.',
    ]);
  }

  // Parse CSV / TSV
  const { delimiter, headers, rows } = parseDelimitedTable(trimmed);
  if (headers.length < 2 || rows.length === 0) {
    return fail(['No transaction rows found. Choose a CSV file with a header row and at least one transaction.'], {
      headers,
      delimiter,
    });
  }

  const detected = detectCsvPresetAndMapping(headers);
  const sourceId = options?.sourceOverride ?? detected.sourceId;
  const sourceName =
    options?.sourceOverride && options.sourceOverride !== detected.sourceId
      ? (SUPPORTED_IMPORT_APPS.find((a) => a.id === options.sourceOverride)?.name ?? detected.sourceName)
      : detected.sourceName;

  const mapping: CsvColumnMapping = {
    ...detected.mapping,
    ...(options?.mappingOverride ?? {}),
  };

  if (mapping.date === null) {
    return fail(['Could not detect a Date column. Map the Date column below to continue.'], {
      sourceId,
      sourceName,
      headers,
      delimiter,
      mapping,
      totalRowsRead: rows.length,
    });
  }
  if (mapping.amount === null && mapping.inflow === null && mapping.outflow === null) {
    return fail(['Could not detect an Amount (or Debit/Credit) column. Map the Amount column below to continue.'], {
      sourceId,
      sourceName,
      headers,
      delimiter,
      mapping,
      totalRowsRead: rows.length,
    });
  }

  const inferredDate = inferSlashDateOrder(rows, mapping.date);
  const slashOrder: SlashDateOrder =
    options?.dateOrderOverride && options.dateOrderOverride !== 'auto'
      ? options.dateOrderOverride
      : inferredDate.order;
  const hasAmbiguousSlashDates =
    inferredDate.ambiguous && (!options?.dateOrderOverride || options.dateOrderOverride === 'auto');
  const skippedRows: SkippedImportRow[] = [];
  const intermediate: IntermediateRow[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowNumber = i + 2; // 1-indexed including header
    const cell = (idx: number | null) => (idx !== null && idx >= 0 && idx < row.length ? row[idx].trim() : '');

    const rawDate = cell(mapping.date);
    const rawTime = cell(mapping.time);
    const occurredAt = parseFlexibleDateIso(rawDate, rawTime, slashOrder);
    if (!occurredAt) {
      skippedRows.push({ rowNumber, reason: `Unrecognized date "${rawDate || '(empty)'}"` });
      continue;
    }

    const currencyCode = normalizeCurrency(cell(mapping.currency), baseCurrency);
    const rawMerchantCell = cell(mapping.merchant);
    const rawNotesCell = cell(mapping.notes);
    const rawCategoryCell = cell(mapping.category);

    const classified = classifyTypeAndAmount({
      sourceId,
      rawAmount: mapping.amount !== null ? cell(mapping.amount) : undefined,
      rawInflow: mapping.inflow !== null ? cell(mapping.inflow) : undefined,
      rawOutflow: mapping.outflow !== null ? cell(mapping.outflow) : undefined,
      rawType: mapping.type !== null ? cell(mapping.type) : undefined,
      rawTransfer: mapping.transferFlag !== null ? cell(mapping.transferFlag) : undefined,
      rawMerchant: rawMerchantCell,
      currencyCode,
      invertAmountSign: Boolean(options?.invertAmountSign),
    });

    if (!classified) {
      skippedRows.push({ rowNumber, reason: 'Missing or zero amount' });
      continue;
    }

    const accountName = cell(mapping.account) || defaultAccountName;
    const explicitToAccount = cell(mapping.toAccount) || classified.ynabTransferTarget || null;
    const merchant =
      (classified.ynabTransferTarget
        ? `Transfer to ${classified.ynabTransferTarget}`
        : rawMerchantCell) ||
      rawNotesCell ||
      rawCategoryCell ||
      (classified.type === 'transfer' ? 'Transfer' : 'Imported Transaction');

    const notes = rawNotesCell && rawNotesCell !== merchant ? rawNotesCell : null;
    const rawTags = cell(mapping.tags);
    const tags = rawTags
      ? rawTags
          .split(/[|,]/)
          .map((t) => t.trim().replace(/^#/, ''))
          .filter(Boolean)
      : [];

    intermediate.push({
      rowNumber,
      occurredAt,
      type: classified.type,
      amountMinor: classified.amountMinor,
      currencyCode,
      accountName,
      toAccountName: explicitToAccount,
      categoryName: rawCategoryCell || null,
      merchant,
      notes,
      tags,
      isTransferHint: classified.isTransferHint,
      rawDirection: classified.rawDirection,
    });
  }

  if (intermediate.length === 0) {
    return fail(['No valid transactions could be parsed with the current column mapping.'], {
      sourceId,
      sourceName,
      headers,
      delimiter,
      mapping,
      totalRowsRead: rows.length,
      skippedRows: skippedRows.slice(0, 20),
    });
  }

  // Pair outgoing + incoming transfer legs in O(N) using amount+currency buckets
  const consumed = new Set<number>();
  let pairedTransfers = 0;
  const transferBuckets = new Map<string, number[]>();
  for (let i = 0; i < intermediate.length; i++) {
    const row = intermediate[i];
    if (!row.isTransferHint || row.toAccountName) continue;
    const key = `${row.amountMinor}|${row.currencyCode}`;
    const list = transferBuckets.get(key);
    if (list) list.push(i);
    else transferBuckets.set(key, [i]);
  }
  for (const indices of transferBuckets.values()) {
    for (let k = 0; k < indices.length; k++) {
      const i = indices[k];
      if (consumed.has(i)) continue;
      const a = intermediate[i];
      const aTime = Date.parse(a.occurredAt);
      for (let m = k + 1; m < indices.length; m++) {
        const j = indices[m];
        if (consumed.has(j)) continue;
        const b = intermediate[j];
        if (b.accountName.toLowerCase() === a.accountName.toLowerCase()) continue;
        if (b.rawDirection === a.rawDirection) continue;
        if (Math.abs(Date.parse(b.occurredAt) - aTime) > 86_400_000) continue;

        const outLeg = a.rawDirection === 'out' ? a : b;
        const inLeg = a.rawDirection === 'out' ? b : a;
        outLeg.type = 'transfer';
        outLeg.toAccountName = inLeg.accountName;
        outLeg.categoryName = null;
        if (!outLeg.merchant || outLeg.merchant === 'Imported Transaction') {
          outLeg.merchant = `Transfer to ${inLeg.accountName}`;
        }
        consumed.add(outLeg === a ? j : i);
        pairedTransfers++;
        break;
      }
    }
  }

  // Deduplicate YNAB double-sided transfers in O(N) using day+amount+currency buckets
  const ynabOutBuckets = new Map<string, number[]>();
  for (let i = 0; i < intermediate.length; i++) {
    const row = intermediate[i];
    if (!row.isTransferHint || !row.toAccountName || row.rawDirection !== 'out') continue;
    const key = `${row.occurredAt.slice(0, 10)}|${row.amountMinor}|${row.currencyCode}|${row.accountName.toLowerCase()}|${row.toAccountName.toLowerCase()}`;
    const list = ynabOutBuckets.get(key);
    if (list) list.push(i);
    else ynabOutBuckets.set(key, [i]);
  }
  for (let i = 0; i < intermediate.length; i++) {
    if (consumed.has(i)) continue;
    const a = intermediate[i];
    if (!a.isTransferHint || !a.toAccountName || a.rawDirection !== 'in') continue;
    const matchKey = `${a.occurredAt.slice(0, 10)}|${a.amountMinor}|${a.currencyCode}|${a.toAccountName.toLowerCase()}|${a.accountName.toLowerCase()}`;
    const candidates = ynabOutBuckets.get(matchKey);
    const matchIdx = candidates?.find((idx) => !consumed.has(idx));
    if (matchIdx !== undefined) {
      intermediate[matchIdx].type = 'transfer';
      intermediate[matchIdx].categoryName = null;
      consumed.add(i);
      pairedTransfers++;
    }
  }

  // Build snapshot accounts & categories (matching existing accounts & categories where possible)
  const snapshot = createEmptySnapshot(existingSnapshot?.settings, nowIso);
  const existingAccounts = (existingSnapshot?.accounts ?? []).filter((a) => !a.deletedAt);
  const existingCategories =
    existingSnapshot && existingSnapshot.categories.length > 0
      ? existingSnapshot.categories.filter((c) => !c.deletedAt)
      : buildDefaultCategories(nowIso);
  const existingRates = existingSnapshot?.exchangeRates ?? [];

  const accountMap = new Map<string, Account>();
  let newAccountsCount = 0;
  let matchedAccountsCount = 0;

  const ensureAccount = (name: string, currencyCode: string): Account => {
    const key = `${name.trim().toLowerCase()}::${currencyCode.toUpperCase()}`;
    const cached = accountMap.get(key);
    if (cached) return cached;

    const existing = existingAccounts.find(
      (a) =>
        a.name.trim().toLowerCase() === name.trim().toLowerCase() &&
        a.currencyCode.toUpperCase() === currencyCode.toUpperCase(),
    );
    if (existing) {
      accountMap.set(key, existing);
      matchedAccountsCount++;
      return existing;
    }

    const lower = name.toLowerCase();
    const accType: Account['type'] = lower.includes('cash')
      ? 'cash'
      : lower.includes('credit')
        ? 'credit_card'
        : lower.includes('saving')
          ? 'savings'
          : lower.includes('debit')
            ? 'debit'
            : lower.includes('bank') || lower.includes('checking')
              ? 'bank'
              : 'other';

    const created: Account = {
      id: deterministicId('imp_acc', `${sourceId}:${key}`),
      name: name.trim(),
      type: accType,
      currencyCode: currencyCode.toUpperCase(),
      openingBalanceMinor: 0,
      currentBalanceMinor: 0,
      creditLimitMinor: null,
      icon:
        accType === 'cash'
          ? 'banknote'
          : accType === 'credit_card' || accType === 'debit'
            ? 'credit-card'
            : accType === 'savings'
              ? 'piggy-bank'
              : 'landmark',
      cardStyle: accType === 'cash' ? 'graphite' : 'slate',
      includeInNetWorth: true,
      isArchived: false,
      sortOrder: existingAccounts.length + newAccountsCount,
      notes: `Imported from ${sourceName}`,
      createdAt: nowIso,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    };
    accountMap.set(key, created);
    newAccountsCount++;
    return created;
  };

  const createdCategories = new Map<string, Category>();
  const ensureCategory = (name: string | null, kind: 'expense' | 'income'): string | null => {
    if (!name || !name.trim()) return null;
    const matched = matchCategoryToExisting(name, kind, existingCategories);
    if (matched) return matched.id;

    const clean = name.trim();
    const key = `${kind}::${clean.toLowerCase()}`;
    const already = createdCategories.get(key);
    if (already) return already.id;

    const created: Category = {
      id: deterministicId('imp_cat', `${sourceId}:${key}`),
      name: clean,
      kind,
      icon: kind === 'income' ? 'banknote' : 'tag',
      color: kind === 'income' ? '#2D9D78' : '#64748B',
      parentId: null,
      sortOrder: 200 + createdCategories.size,
      isSystem: false,
      isArchived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    };
    createdCategories.set(key, created);
    return created.id;
  };

  // Build transactions with deterministic occurrence-indexed IDs so identical same-day
  // purchases (e.g. 2 coffees) stay distinct, while re-importing the same file deduplicates.
  const fingerprintCounts = new Map<string, number>();
  const existingTxIds = new Set((existingSnapshot?.transactions ?? []).map((t) => t.id));
  let duplicateTransactionCount = 0;
  let earliest: string | null = null;
  let latest: string | null = null;
  const sampleTransactions: AppImportSampleRow[] = [];

  for (let i = 0; i < intermediate.length; i++) {
    if (consumed.has(i)) continue;
    const item = intermediate[i];

    const fromAcc = ensureAccount(item.accountName, item.currencyCode);
    const toAcc =
      item.type === 'transfer' && item.toAccountName
        ? ensureAccount(item.toAccountName, item.currencyCode)
        : null;

    const finalType: TransactionType =
      item.type === 'transfer' && (!toAcc || toAcc.id === fromAcc.id)
        ? 'adjustment'
        : item.type;

    const categoryId =
      finalType === 'expense' || finalType === 'income'
        ? ensureCategory(item.categoryName, finalType)
        : null;

    const fpBase = [
      sourceId,
      item.occurredAt.slice(0, 10),
      finalType,
      item.amountMinor,
      item.currencyCode,
      fromAcc.id,
      toAcc?.id ?? '',
      item.merchant.toLowerCase(),
    ].join('|');
    const occ = (fingerprintCounts.get(fpBase) ?? 0) + 1;
    fingerprintCounts.set(fpBase, occ);
    const txId = deterministicId('imp_tx', `${fpBase}#${occ}`);

    if (existingTxIds.has(txId)) {
      duplicateTransactionCount++;
    }

    const sameCurrency = item.currencyCode.toUpperCase() === baseCurrency;
    const resolvedFx = sameCurrency
      ? 1
      : (resolveExchangeRate(item.currencyCode, baseCurrency, existingRates)?.rate ?? null);
    const convertedBaseMinor = sameCurrency
      ? item.amountMinor
      : convertMinorAmount(item.amountMinor, item.currencyCode, baseCurrency, resolvedFx);

    const tx: Transaction = {
      id: txId,
      type: finalType,
      amountMinor: item.amountMinor,
      adjustmentSign: finalType === 'adjustment' ? (item.rawDirection === 'in' ? 1 : -1) : null,
      currencyCode: item.currencyCode,
      baseCurrencyCode: baseCurrency,
      exchangeRate: resolvedFx,
      convertedBaseAmountMinor: convertedBaseMinor,
      accountId: fromAcc.id,
      toAccountId: finalType === 'transfer' && toAcc ? toAcc.id : null,
      toAmountMinor: finalType === 'transfer' ? item.amountMinor : null,
      toCurrencyCode: finalType === 'transfer' && toAcc ? toAcc.currencyCode : null,
      categoryId,
      subcategoryId: null,
      merchant: item.merchant,
      notes: item.notes,
      tags: item.tags,
      occurredAt: item.occurredAt,
      recurringId: null,
      recurringOccurrenceDate: null,
      savingsGoalId: null,
      vehicleId: null,
      vehicleExpenseKind: null,
      fuelLiters: null,
      fuelPricePerLiterMinor: null,
      odometerKm: null,
      isFullTank: null,
      isExcludedFromReports: finalType === 'adjustment',
      createdAt: nowIso,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    };

    snapshot.transactions.push(tx);
    if (!earliest || tx.occurredAt < earliest) earliest = tx.occurredAt;
    if (!latest || tx.occurredAt > latest) latest = tx.occurredAt;

    if (sampleTransactions.length < 4) {
      const catLabel =
        categoryId
          ? (existingCategories.find((c) => c.id === categoryId)?.name ??
            Array.from(createdCategories.values()).find((c) => c.id === categoryId)?.name ??
            item.categoryName)
          : null;
      sampleTransactions.push({
        date: tx.occurredAt.slice(0, 10),
        type: tx.type,
        merchant: tx.merchant,
        amountMinor: tx.amountMinor,
        currencyCode: tx.currencyCode,
        accountName: fromAcc.name,
        categoryName: catLabel,
      });
    }
  }

  // Only include newly created accounts/categories in the merge snapshot so we don't overwrite
  // existing accounts' opening balances or custom icons/styles on merge!
  const allNewAccounts = Array.from(accountMap.values()).filter(
    (a) => !existingAccounts.some((ex) => ex.id === a.id),
  );
  snapshot.accounts = recalculateAllAccountBalances(
    allNewAccounts,
    snapshot.transactions,
    existingRates,
  );
  snapshot.categories = Array.from(createdCategories.values());

  const warnings: string[] = [];
  if (hasAmbiguousSlashDates) {
    warnings.push(
      'Dates like 01/02/2026 are ambiguous (MM/DD vs DD/MM) because no day exceeded 12. Interpreted as MM/DD/YYYY; verify the sample dates below.',
    );
  }
  if (pairedTransfers > 0) {
    warnings.push(`Paired ${pairedTransfers} transfer(s) so moving money between accounts is never double-counted.`);
  }
  if (skippedRows.length > 0) {
    warnings.push(`${skippedRows.length} row(s) were skipped because of missing amounts or unrecognized dates.`);
  }
  if (duplicateTransactionCount > 0) {
    warnings.push(`${duplicateTransactionCount} transaction(s) match records already in Pochette and will not be duplicated.`);
  }
  if (newAccountsCount > 0) {
    warnings.push(
      `${newAccountsCount} new account(s) will be created with opening balance 0; you can adjust starting balances anytime in Accounts.`,
    );
  }

  return {
    valid: true,
    sourceId,
    sourceName,
    isJson: false,
    headers,
    delimiter,
    mapping,
    totalRowsRead: rows.length,
    skippedRows,
    duplicateTransactionCount,
    newAccountsCount,
    matchedAccountsCount,
    newCategoriesCount: createdCategories.size,
    dateRange: { earliest, latest },
    sampleTransactions,
    warnings,
    errors: [],
    snapshot,
  };
}

export async function commitAppImport(
  rawText: string,
  options?: CsvImportOptions & { db?: DatabaseRepository },
): Promise<AppImportCommitResult> {
  const db = options?.db ?? getDatabase();
  const existing = await db.loadFullSnapshot();
  const preview = previewAppImport(rawText, existing, options);

  if (!preview.valid || !preview.snapshot) {
    return {
      ok: false,
      sourceName: preview.sourceName,
      importedTransactions: 0,
      importedAccounts: 0,
      importedCategories: 0,
      skippedDuplicates: 0,
      error: preview.errors[0] ?? 'Could not import this file.',
    };
  }

  const mergeResult = await db.mergeAllData(preview.snapshot, { seedCloud: true });

  // Recalculate all account balances cleanly after merging into existing accounts
  const updatedSnapshot = await db.loadFullSnapshot();
  const recomputedAccounts = recalculateAllAccountBalances(
    updatedSnapshot.accounts,
    updatedSnapshot.transactions,
    updatedSnapshot.exchangeRates,
  );
  for (const acc of recomputedAccounts) {
    const prev = updatedSnapshot.accounts.find((a) => a.id === acc.id);
    if (prev && prev.currentBalanceMinor !== acc.currentBalanceMinor) {
      await db.upsertAccount(acc);
    }
  }

  return {
    ok: true,
    sourceName: preview.sourceName,
    importedTransactions: Math.max(0, preview.snapshot.transactions.length - preview.duplicateTransactionCount),
    importedAccounts: preview.newAccountsCount,
    importedCategories: preview.newCategoriesCount,
    skippedDuplicates: preview.duplicateTransactionCount,
    mergeResult,
  };
}
