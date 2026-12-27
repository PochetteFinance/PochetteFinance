import type { Account, Category, Transaction } from '@/types/domain';
import { readWallet } from './walletImport';
import { getCurrencyInfo } from '@/utils/currencies';
import { generateId } from '@/utils/id';
import { minorToMajorNumber } from '@/utils/money';
import {
  buildDefaultSettings,
  getDatabase,
  type DatabaseRepository,
  type DatabaseSnapshot,
  type MergeResult,
} from './database';

export const BACKUP_FORMAT_VERSION = 1;
export const BACKUP_APP_ID = 'mizan';
const DEFAULT_KDF_ITERATIONS = 10_000;

// ============================================================================
// Pure-JS UTF-8, Base64, SHA-256, HMAC-SHA256 & PBKDF2 (Hermes/iOS/Android/Web)
// ============================================================================

function utf8ToBytes(str: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let cp = str.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < str.length) {
      const low = str.charCodeAt(++i);
      cp = 0x10000 + ((cp - 0xd800) << 10) + (low - 0xdc00);
    }
    if (cp < 0x80) {
      bytes.push(cp);
    } else if (cp < 0x800) {
      bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp < 0x10000) {
      bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      bytes.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f),
      );
    }
  }
  return new Uint8Array(bytes);
}

function bytesToUtf8(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder().decode(bytes);
  }
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i++];
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
    } else if ((b0 & 0xe0) === 0xc0) {
      const b1 = bytes[i++] ?? 0;
      out += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
    } else if ((b0 & 0xf0) === 0xe0) {
      const b1 = bytes[i++] ?? 0;
      const b2 = bytes[i++] ?? 0;
      out += String.fromCharCode(((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f));
    } else {
      const b1 = bytes[i++] ?? 0;
      const b2 = bytes[i++] ?? 0;
      const b3 = bytes[i++] ?? 0;
      const cp =
        (((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f)) - 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    }
  }
  return out;
}

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += B64_CHARS[(triplet >> 18) & 63];
    out += B64_CHARS[(triplet >> 12) & 63];
    out += i + 1 < bytes.length ? B64_CHARS[(triplet >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? B64_CHARS[triplet & 63] : '=';
  }
  return out;
}

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, '');
  if (clean.length % 4 !== 0) {
    throw new Error('Invalid base64 length');
  }
  const pad = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const out = new Uint8Array((clean.length / 4) * 3 - pad);
  let pos = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = B64_CHARS.indexOf(clean[i]);
    const c1 = B64_CHARS.indexOf(clean[i + 1]);
    const c2 = clean[i + 2] === '=' ? 0 : B64_CHARS.indexOf(clean[i + 2]);
    const c3 = clean[i + 3] === '=' ? 0 : B64_CHARS.indexOf(clean[i + 3]);
    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) {
      throw new Error('Invalid base64 character');
    }
    const triplet = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    out[pos++] = (triplet >> 16) & 0xff;
    if (clean[i + 2] !== '=') out[pos++] = (triplet >> 8) & 0xff;
    if (clean[i + 3] !== '=') out[pos++] = triplet & 0xff;
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256Bytes(message: Uint8Array): Uint8Array {
  const bitLen = message.length * 8;
  const paddedLen = Math.ceil((message.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(message);
  padded[message.length] = 0x80;

  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 =
        ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^
        ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^
        (w[i - 15] >>> 3);
      const s1 =
        ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^
        ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^
        (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const digest = new Uint8Array(32);
  const outView = new DataView(digest.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  outView.setUint32(20, h5, false);
  outView.setUint32(24, h6, false);
  outView.setUint32(28, h7, false);
  return digest;
}

export function sha256Hex(text: string): string {
  return bytesToHex(sha256Bytes(utf8ToBytes(text)));
}

export function hmacSha256(key: Uint8Array, message: Uint8Array): Uint8Array {
  const blockSize = 64;
  const normalizedKey = new Uint8Array(blockSize);
  if (key.length > blockSize) {
    normalizedKey.set(sha256Bytes(key));
  } else {
    normalizedKey.set(key);
  }

  const oKeyPad = new Uint8Array(blockSize);
  const iKeyPad = new Uint8Array(blockSize);
  for (let i = 0; i < blockSize; i++) {
    oKeyPad[i] = normalizedKey[i] ^ 0x5c;
    iKeyPad[i] = normalizedKey[i] ^ 0x36;
  }

  const innerInput = new Uint8Array(blockSize + message.length);
  innerInput.set(iKeyPad);
  innerInput.set(message, blockSize);
  const innerHash = sha256Bytes(innerInput);

  const outerInput = new Uint8Array(blockSize + 32);
  outerInput.set(oKeyPad);
  outerInput.set(innerHash, blockSize);
  return sha256Bytes(outerInput);
}

function pbkdf2Sha256(
  passwordBytes: Uint8Array,
  salt: Uint8Array,
  iterations: number,
  keyLengthBytes: number,
): Uint8Array {
  const blocks = Math.ceil(keyLengthBytes / 32);
  const out = new Uint8Array(blocks * 32);

  for (let block = 1; block <= blocks; block++) {
    const saltAndIndex = new Uint8Array(salt.length + 4);
    saltAndIndex.set(salt);
    saltAndIndex[salt.length] = (block >>> 24) & 0xff;
    saltAndIndex[salt.length + 1] = (block >>> 16) & 0xff;
    saltAndIndex[salt.length + 2] = (block >>> 8) & 0xff;
    saltAndIndex[salt.length + 3] = block & 0xff;

    let u = hmacSha256(passwordBytes, saltAndIndex);
    const t = new Uint8Array(u);
    for (let iter = 1; iter < iterations; iter++) {
      u = hmacSha256(passwordBytes, u);
      for (let j = 0; j < 32; j++) {
        t[j] ^= u[j];
      }
    }
    out.set(t, (block - 1) * 32);
  }

  return out.slice(0, keyLengthBytes);
}

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
    return bytes;
  }
  for (let i = 0; i < length; i++) {
    bytes[i] = Math.floor(Math.random() * 256);
  }
  return bytes;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function xorKeystream(data: Uint8Array, encKey: Uint8Array, nonce: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length);
  const blockInput = new Uint8Array(nonce.length + 4);
  blockInput.set(nonce);

  let counter = 0;
  for (let offset = 0; offset < data.length; offset += 32) {
    blockInput[nonce.length] = (counter >>> 24) & 0xff;
    blockInput[nonce.length + 1] = (counter >>> 16) & 0xff;
    blockInput[nonce.length + 2] = (counter >>> 8) & 0xff;
    blockInput[nonce.length + 3] = counter & 0xff;
    const keystreamBlock = hmacSha256(encKey, blockInput);
    const end = Math.min(32, data.length - offset);
    for (let j = 0; j < end; j++) {
      out[offset + j] = data[offset + j] ^ keystreamBlock[j];
    }
    counter += 1;
  }
  return out;
}

// ============================================================================
// Backup Envelope Types & Creation / Verification / Preview / Restore
// ============================================================================

export type BackupDataSection = Omit<DatabaseSnapshot, 'syncOutbox'>;

export interface PlainBackupEnvelope {
  app: typeof BACKUP_APP_ID;
  formatVersion: number;
  exportedAt: string;
  encrypted: false;
  checksum: string;
  data: BackupDataSection;
}

export interface EncryptedBackupEnvelope {
  app: typeof BACKUP_APP_ID;
  formatVersion: number;
  exportedAt: string;
  encrypted: true;
  kdf: 'PBKDF2-HMAC-SHA256';
  cipher: 'HMAC-SHA256-CTR-ETM';
  iterations: number;
  salt: string; // base64
  nonce: string; // base64
  ciphertext: string; // base64
  authTag: string; // base64
}

export type BackupFileEnvelope = PlainBackupEnvelope | EncryptedBackupEnvelope;

export interface BackupEntityCounts {
  accounts: number;
  categories: number;
  transactions: number;
  budgets: number;
  savingsGoals: number;
  goalContributions: number;
  vehicles: number;
  recurringRules: number;
  exchangeRates: number;
}

export interface BackupPreviewResult {
  wallet?: boolean;
  valid: boolean;
  encrypted: boolean;
  requiresPassword: boolean;
  formatVersion: number | null;
  exportedAt: string | null;
  counts: BackupEntityCounts | null;
  dateRange: { earliest: string | null; latest: string | null } | null;
  duplicateTransactionCount: number;
  warnings: string[];
  errors: string[];
  data: BackupDataSection | null;
}

export interface BackupRestoreResult {
  ok: boolean;
  mode: 'replace' | 'merge';
  counts?: BackupEntityCounts;
  mergeResult?: MergeResult;
  error?: string;
}

function stripOutbox(snapshot: DatabaseSnapshot): BackupDataSection {
  return {
    settings: buildDefaultSettings(snapshot.settings),
    accounts: snapshot.accounts,
    categories: snapshot.categories,
    transactions: snapshot.transactions,
    budgets: snapshot.budgets,
    savingsGoals: snapshot.savingsGoals,
    goalContributions: snapshot.goalContributions,
    vehicles: snapshot.vehicles,
    recurringRules: snapshot.recurringRules,
    recurringOccurrences: snapshot.recurringOccurrences,
    exchangeRates: snapshot.exchangeRates,
    monthlyReports: snapshot.monthlyReports ?? [],
    iouPeople: snapshot.iouPeople ?? [],
    iouItems: snapshot.iouItems ?? [],
    iouSettlements: snapshot.iouSettlements ?? [],
  };
}

export function createBackupPayload(
  snapshot: DatabaseSnapshot,
  options?: { password?: string; iterations?: number },
): BackupFileEnvelope {
  const exportedAt = new Date().toISOString();
  const data = stripOutbox(snapshot);
  const canonicalJson = JSON.stringify(data);
  const password = options?.password?.trim();

  if (password && password.length > 0) {
    const iterations = options?.iterations ?? DEFAULT_KDF_ITERATIONS;
    const salt = randomBytes(16);
    const nonce = randomBytes(16);
    const derived = pbkdf2Sha256(utf8ToBytes(password), salt, iterations, 64);
    const encKey = derived.slice(0, 32);
    const macKey = derived.slice(32, 64);

    const plaintext = utf8ToBytes(canonicalJson);
    const ciphertext = xorKeystream(plaintext, encKey, nonce);

    const authInput = new Uint8Array(salt.length + nonce.length + ciphertext.length);
    authInput.set(salt, 0);
    authInput.set(nonce, salt.length);
    authInput.set(ciphertext, salt.length + nonce.length);
    const authTag = hmacSha256(macKey, authInput);

    return {
      app: BACKUP_APP_ID,
      formatVersion: BACKUP_FORMAT_VERSION,
      exportedAt,
      encrypted: true,
      kdf: 'PBKDF2-HMAC-SHA256',
      cipher: 'HMAC-SHA256-CTR-ETM',
      iterations,
      salt: bytesToBase64(salt),
      nonce: bytesToBase64(nonce),
      ciphertext: bytesToBase64(ciphertext),
      authTag: bytesToBase64(authTag),
    };
  }

  return {
    app: BACKUP_APP_ID,
    formatVersion: BACKUP_FORMAT_VERSION,
    exportedAt,
    encrypted: false,
    checksum: sha256Hex(canonicalJson),
    data,
  };
}

export function serializeBackup(
  snapshot: DatabaseSnapshot,
  options?: { password?: string; iterations?: number },
): string {
  return JSON.stringify(createBackupPayload(snapshot, options), null, 2);
}

function validateBackupDataStructure(raw: unknown): {
  data: BackupDataSection | null;
  errors: string[];
  warnings: string[];
} {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!raw || typeof raw !== 'object') {
    return { data: null, errors: ['Backup payload data is missing or corrupted.'], warnings };
  }

  const obj = raw as Record<string, unknown>;
  const requiredArrays = [
    'accounts',
    'categories',
    'transactions',
    'budgets',
    'savingsGoals',
    'vehicles',
    'recurringRules',
    'exchangeRates',
  ] as const;

  for (const key of requiredArrays) {
    if (!Array.isArray(obj[key])) {
      errors.push(`Backup is missing required collection "${key}".`);
    }
  }

  if (errors.length > 0) {
    return { data: null, errors, warnings };
  }

  const data: BackupDataSection = {
    settings: buildDefaultSettings(
      typeof obj.settings === 'object' && obj.settings !== null
        ? (obj.settings as Partial<DatabaseSnapshot['settings']>)
        : undefined,
    ),
    accounts: obj.accounts as DatabaseSnapshot['accounts'],
    categories: obj.categories as DatabaseSnapshot['categories'],
    transactions: obj.transactions as DatabaseSnapshot['transactions'],
    budgets: obj.budgets as DatabaseSnapshot['budgets'],
    savingsGoals: obj.savingsGoals as DatabaseSnapshot['savingsGoals'],
    goalContributions: Array.isArray(obj.goalContributions)
      ? (obj.goalContributions as DatabaseSnapshot['goalContributions'])
      : [],
    vehicles: obj.vehicles as DatabaseSnapshot['vehicles'],
    recurringRules: obj.recurringRules as DatabaseSnapshot['recurringRules'],
    recurringOccurrences: Array.isArray(obj.recurringOccurrences)
      ? (obj.recurringOccurrences as DatabaseSnapshot['recurringOccurrences'])
      : [],
    exchangeRates: obj.exchangeRates as DatabaseSnapshot['exchangeRates'],
    monthlyReports: Array.isArray(obj.monthlyReports)
      ? (obj.monthlyReports as DatabaseSnapshot['monthlyReports'])
      : [],
    iouPeople: Array.isArray(obj.iouPeople)
      ? (obj.iouPeople as NonNullable<DatabaseSnapshot['iouPeople']>)
      : [],
    iouItems: Array.isArray(obj.iouItems)
      ? (obj.iouItems as NonNullable<DatabaseSnapshot['iouItems']>)
      : [],
    iouSettlements: Array.isArray(obj.iouSettlements)
      ? (obj.iouSettlements as NonNullable<DatabaseSnapshot['iouSettlements']>)
      : [],
  };

  return { data, errors, warnings };
}

function computeBackupCounts(data: BackupDataSection): BackupEntityCounts {
  return {
    accounts: data.accounts.filter((a) => a.deletedAt == null).length,
    categories: data.categories.filter((c) => c.deletedAt == null).length,
    transactions: data.transactions.filter((t) => t.deletedAt == null).length,
    budgets: data.budgets.filter((b) => b.deletedAt == null).length,
    savingsGoals: data.savingsGoals.filter((g) => g.deletedAt == null).length,
    goalContributions: data.goalContributions.filter((c) => c.deletedAt == null).length,
    vehicles: data.vehicles.filter((v) => v.deletedAt == null).length,
    recurringRules: data.recurringRules.filter((r) => r.deletedAt == null).length,
    exchangeRates: data.exchangeRates.length,
  };
}

export function previewBackup(
  rawText: string,
  password?: string,
  existingSnapshot?: DatabaseSnapshot,
): BackupPreviewResult {
  const baseFail = (
    errors: string[],
    partial?: Partial<BackupPreviewResult>,
  ): BackupPreviewResult => ({
    valid: false,
    encrypted: false,
    requiresPassword: false,
    formatVersion: null,
    exportedAt: null,
    counts: null,
    dateRange: null,
    duplicateTransactionCount: 0,
    warnings: [],
    errors,
    data: null,
    ...partial,
  });

  if (!rawText || typeof rawText !== 'string') {
    return baseFail(['Backup file is empty.']);
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    return baseFail(['Backup file is not valid JSON.']);
  }

  if (!parsed || typeof parsed !== 'object') {
    return baseFail(['Backup file root must be a JSON object.']);
  }

  const wallet = parsed.source === 'Wallet by BudgetBakers' && !parsed.app;
  if (!wallet && parsed.app !== BACKUP_APP_ID) {
    return baseFail(['This file is not a valid Pochette backup archive.']);
  }

  const formatVersion = wallet ? 1 : typeof parsed.formatVersion === 'number' ? parsed.formatVersion : null;
  const exportedAt = typeof parsed.exportedAt === 'string' ? parsed.exportedAt : null;

  if (formatVersion == null || formatVersion < 1 || formatVersion > BACKUP_FORMAT_VERSION) {
    return baseFail(
      [
        `Unsupported backup format version (${String(parsed.formatVersion)}). Please update Pochette to restore this archive.`,
      ],
      { formatVersion, exportedAt },
    );
  }

  const warnings: string[] = [];
  let dataSectionRaw: unknown = null;

  if (wallet) {
    try {
      const result = readWallet(parsed, existingSnapshot);
      dataSectionRaw = result.snapshot;
      warnings.push(...result.warnings);
    } catch (error) {
      return baseFail([error instanceof Error ? error.message : 'Invalid Wallet export.']);
    }
  } else if (parsed.encrypted === true) {
    if (!password || password.trim().length === 0) {
      return baseFail(['This backup is password-protected. Enter the backup password to preview and restore.'], {
        encrypted: true,
        requiresPassword: true,
        formatVersion,
        exportedAt,
      });
    }

    try {
      const salt = base64ToBytes(String(parsed.salt ?? ''));
      const nonce = base64ToBytes(String(parsed.nonce ?? ''));
      const ciphertext = base64ToBytes(String(parsed.ciphertext ?? ''));
      const authTag = base64ToBytes(String(parsed.authTag ?? ''));
      const iterations =
        typeof parsed.iterations === 'number' && parsed.iterations >= 1000
          ? parsed.iterations
          : DEFAULT_KDF_ITERATIONS;

      const derived = pbkdf2Sha256(utf8ToBytes(password.trim()), salt, iterations, 64);
      const encKey = derived.slice(0, 32);
      const macKey = derived.slice(32, 64);

      const authInput = new Uint8Array(salt.length + nonce.length + ciphertext.length);
      authInput.set(salt, 0);
      authInput.set(nonce, salt.length);
      authInput.set(ciphertext, salt.length + nonce.length);
      const expectedTag = hmacSha256(macKey, authInput);

      if (!constantTimeEqual(authTag, expectedTag)) {
        return baseFail(['Incorrect password or corrupted encrypted backup file.'], {
          encrypted: true,
          requiresPassword: true,
          formatVersion,
          exportedAt,
        });
      }

      const plaintextBytes = xorKeystream(ciphertext, encKey, nonce);
      dataSectionRaw = JSON.parse(bytesToUtf8(plaintextBytes));
    } catch {
      return baseFail(['Failed to decrypt backup file. The archive may be corrupted.'], {
        encrypted: true,
        requiresPassword: true,
        formatVersion,
        exportedAt,
      });
    }
  } else {
    warnings.push('Unencrypted backup file. Keep this file private and delete temporary copies.');
    const checksum = typeof parsed.checksum === 'string' ? parsed.checksum : null;
    if (!checksum) {
      return baseFail(['Backup integrity checksum is missing.'], {
        encrypted: false,
        formatVersion,
        exportedAt,
      });
    }
    const computed = sha256Hex(JSON.stringify(parsed.data));
    if (computed !== checksum) {
      return baseFail(['Backup integrity check failed. The file has been modified or corrupted.'], {
        encrypted: false,
        formatVersion,
        exportedAt,
      });
    }
    dataSectionRaw = parsed.data;
  }

  const validated = validateBackupDataStructure(dataSectionRaw);
  if (!validated.data || validated.errors.length > 0) {
    return baseFail(validated.errors, {
      encrypted: parsed.encrypted === true,
      formatVersion,
      exportedAt,
      warnings: [...warnings, ...validated.warnings],
    });
  }

  const activeTxs = validated.data.transactions.filter((t) => t.deletedAt == null);
  let earliest: string | null = null;
  let latest: string | null = null;
  for (const tx of activeTxs) {
    if (!earliest || tx.occurredAt < earliest) earliest = tx.occurredAt;
    if (!latest || tx.occurredAt > latest) latest = tx.occurredAt;
  }

  let duplicateTransactionCount = 0;
  if (existingSnapshot) {
    const existingIds = new Set(existingSnapshot.transactions.map((t) => t.id));
    for (const tx of activeTxs) {
      if (existingIds.has(tx.id)) {
        duplicateTransactionCount += 1;
      }
    }
    if (duplicateTransactionCount > 0) {
      warnings.push(
        `${duplicateTransactionCount} transaction(s) already exist on this device (merge will keep the newest version).`,
      );
    }
  }

  return {
    valid: true,
    wallet,
    encrypted: parsed.encrypted === true,
    requiresPassword: false,
    formatVersion,
    exportedAt,
    counts: computeBackupCounts(validated.data),
    dateRange: { earliest, latest },
    duplicateTransactionCount,
    warnings: [...warnings, ...validated.warnings],
    errors: [],
    data: validated.data,
  };
}

export async function restoreBackup(
  rawText: string,
  options?: {
    password?: string;
    mode?: 'replace' | 'merge';
    db?: DatabaseRepository;
  },
): Promise<BackupRestoreResult> {
  const db = options?.db ?? getDatabase();
  const existing = await db.loadFullSnapshot();
  const preview = previewBackup(rawText, options?.password, existing);
  const mode = preview.wallet ? 'merge' : options?.mode ?? 'replace';

  if (!preview.valid || !preview.data) {
    return {
      ok: false,
      mode,
      error: preview.errors[0] ?? 'Invalid backup archive.',
    };
  }

  const incomingSnapshot: DatabaseSnapshot = {
    ...preview.data,
    syncOutbox: [],
  };

  if (mode === 'merge') {
    const mergeResult = await db.mergeAllData(incomingSnapshot, { seedCloud: true });
    return {
      ok: true,
      mode,
      counts: preview.counts ?? undefined,
      mergeResult,
    };
  }

  const nowIso = new Date().toISOString();
  const stampUpdated = <T extends { updatedAt: string }>(items: readonly T[]): T[] =>
    items.map((item) => (item.updatedAt < nowIso ? { ...item, updatedAt: nowIso } : item));
  const stampedAccounts = stampUpdated(incomingSnapshot.accounts);
  const stampedCategories = stampUpdated(incomingSnapshot.categories);
  const stampedTransactions = stampUpdated(incomingSnapshot.transactions);
  const stampedBudgets = stampUpdated(incomingSnapshot.budgets);
  const stampedGoals = stampUpdated(incomingSnapshot.savingsGoals);
  const stampedContributions = stampUpdated(incomingSnapshot.goalContributions);
  const stampedVehicles = stampUpdated(incomingSnapshot.vehicles);
  const stampedRules = stampUpdated(incomingSnapshot.recurringRules);
  const stampedOccurrences = incomingSnapshot.recurringOccurrences.map((o) =>
    o.createdAt < nowIso ? { ...o, createdAt: nowIso } : o,
  );
  const stampedRates = stampUpdated(incomingSnapshot.exchangeRates);

  const shouldQueueSync = Boolean(existing.settings.cloudSyncEnabled || existing.settings.syncOwnerId);
  const seedOutbox = shouldQueueSync
    ? [
        ...stampedCategories.map((c) => ({
          id: generateId(),
          entityType: 'categories' as const,
          entityId: c.id,
          operation: 'upsert' as const,
          payloadJson: JSON.stringify(c),
          createdAt: nowIso,
          retryCount: 0,
          lastError: null,
        })),
        ...stampedAccounts.map((a) => ({
          id: generateId(),
          entityType: 'accounts' as const,
          entityId: a.id,
          operation: 'upsert' as const,
          payloadJson: JSON.stringify(a),
          createdAt: nowIso,
          retryCount: 0,
          lastError: null,
        })),
        ...stampedRates.map((r) => ({
          id: generateId(),
          entityType: 'exchange_rates' as const,
          entityId: r.id,
          operation: 'upsert' as const,
          payloadJson: JSON.stringify(r),
          createdAt: nowIso,
          retryCount: 0,
          lastError: null,
        })),
        ...stampedVehicles.map((v) => ({
          id: generateId(),
          entityType: 'vehicles' as const,
          entityId: v.id,
          operation: 'upsert' as const,
          payloadJson: JSON.stringify(v),
          createdAt: nowIso,
          retryCount: 0,
          lastError: null,
        })),
        ...stampedGoals.map((g) => ({
          id: generateId(),
          entityType: 'savings_goals' as const,
          entityId: g.id,
          operation: 'upsert' as const,
          payloadJson: JSON.stringify(g),
          createdAt: nowIso,
          retryCount: 0,
          lastError: null,
        })),
        ...stampedRules.map((rr) => ({
          id: generateId(),
          entityType: 'recurring_rules' as const,
          entityId: rr.id,
          operation: 'upsert' as const,
          payloadJson: JSON.stringify(rr),
          createdAt: nowIso,
          retryCount: 0,
          lastError: null,
        })),
        ...stampedTransactions.map((tx) => ({
          id: generateId(),
          entityType: 'transactions' as const,
          entityId: tx.id,
          operation: 'upsert' as const,
          payloadJson: JSON.stringify(tx),
          createdAt: nowIso,
          retryCount: 0,
          lastError: null,
        })),
        ...stampedBudgets.map((b) => ({
          id: generateId(),
          entityType: 'budgets' as const,
          entityId: b.id,
          operation: 'upsert' as const,
          payloadJson: JSON.stringify(b),
          createdAt: nowIso,
          retryCount: 0,
          lastError: null,
        })),
        ...stampedContributions.map((gc) => ({
          id: generateId(),
          entityType: 'goal_contributions' as const,
          entityId: gc.id,
          operation: 'upsert' as const,
          payloadJson: JSON.stringify(gc),
          createdAt: nowIso,
          retryCount: 0,
          lastError: null,
        })),
        ...stampedOccurrences.map((occ) => ({
          id: generateId(),
          entityType: 'recurring_occurrences' as const,
          entityId: occ.id,
          operation: 'upsert' as const,
          payloadJson: JSON.stringify(occ),
          createdAt: nowIso,
          retryCount: 0,
          lastError: null,
        })),
      ]
    : [];

  const replaceSnapshot: DatabaseSnapshot = {
    ...incomingSnapshot,
    settings: buildDefaultSettings({
      ...incomingSnapshot.settings,
      cloudSyncEnabled: existing.settings.cloudSyncEnabled,
      syncOwnerId: existing.settings.syncOwnerId,
      syncEpoch: existing.settings.syncEpoch,
      lastSyncedAt: null,
    }),
    accounts: stampedAccounts,
    categories: stampedCategories,
    transactions: stampedTransactions,
    budgets: stampedBudgets,
    savingsGoals: stampedGoals,
    goalContributions: stampedContributions,
    vehicles: stampedVehicles,
    recurringRules: stampedRules,
    recurringOccurrences: stampedOccurrences,
    exchangeRates: stampedRates,
    iouPeople: stampUpdated(incomingSnapshot.iouPeople ?? []),
    iouItems: stampUpdated(incomingSnapshot.iouItems ?? []),
    iouSettlements: stampUpdated(incomingSnapshot.iouSettlements ?? []),
    syncOutbox: seedOutbox,
  };

  await db.replaceAllData(replaceSnapshot);
  return {
    ok: true,
    mode,
    counts: preview.counts ?? undefined,
  };
}

// ============================================================================
// RFC-4180 CSV Transaction Export
// ============================================================================

export function escapeCsvCell(value: string | number | null | undefined): string {
  if (value == null) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatMinorDecimal(amountMinor: number, currencyCode: string): string {
  const { minorUnitDigits } = getCurrencyInfo(currencyCode);
  return minorToMajorNumber(amountMinor, currencyCode).toFixed(minorUnitDigits);
}

export const CSV_EXPORT_HEADERS = [
  'date',
  'time',
  'type',
  'merchant',
  'amount',
  'currency',
  'base_currency',
  'exchange_rate',
  'converted_base_amount',
  'account',
  'to_account',
  'category',
  'tags',
  'vehicle_kind',
  'notes',
] as const;

export function buildCsvExport(
  transactions: readonly Transaction[],
  accounts: readonly Account[],
  categories: readonly Category[],
): string {
  const accountNames = new Map<string, string>();
  for (const a of accounts) accountNames.set(a.id, a.name);

  const categoryNames = new Map<string, string>();
  for (const c of categories) categoryNames.set(c.id, c.name);

  const rows: string[] = [CSV_EXPORT_HEADERS.join(',')];

  const active = transactions
    .filter((t) => t.deletedAt == null)
    .slice()
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));

  for (const tx of active) {
    const occurred = new Date(tx.occurredAt);
    const validDate = !Number.isNaN(occurred.getTime());
    const dateStr = validDate
      ? `${occurred.getFullYear()}-${String(occurred.getMonth() + 1).padStart(2, '0')}-${String(occurred.getDate()).padStart(2, '0')}`
      : tx.occurredAt.slice(0, 10);
    const timeStr = validDate
      ? `${String(occurred.getHours()).padStart(2, '0')}:${String(occurred.getMinutes()).padStart(2, '0')}`
      : '';

    const signedMinor =
      tx.type === 'adjustment' && tx.adjustmentSign === -1 ? -tx.amountMinor : tx.amountMinor;
    const amountStr = formatMinorDecimal(signedMinor, tx.currencyCode);
    const convertedStr =
      tx.convertedBaseAmountMinor != null
        ? formatMinorDecimal(tx.convertedBaseAmountMinor, tx.baseCurrencyCode)
        : '';

    const cells = [
      dateStr,
      timeStr,
      tx.type,
      tx.merchant,
      amountStr,
      tx.currencyCode,
      tx.baseCurrencyCode,
      tx.exchangeRate != null ? String(tx.exchangeRate) : '',
      convertedStr,
      accountNames.get(tx.accountId) ?? tx.accountId,
      tx.toAccountId ? (accountNames.get(tx.toAccountId) ?? tx.toAccountId) : '',
      tx.categoryId ? (categoryNames.get(tx.categoryId) ?? tx.categoryId) : '',
      tx.tags.join('; '),
      tx.vehicleExpenseKind ?? '',
      tx.notes ?? '',
    ];

    rows.push(cells.map(escapeCsvCell).join(','));
  }

  return rows.join('\r\n');
}

// ============================================================================
// Platform Export / Share Helpers (iOS, Android via SDK 58 FileSystem, & Web)
// ============================================================================

async function exportTextFile(params: {
  content: string;
  filename: string;
  mimeType: string;
  dialogTitle: string;
}): Promise<{ ok: boolean; uri?: string; filename: string; error?: string }> {
  const { content, filename, mimeType, dialogTitle } = params;

  // Web browser download
  if (
    typeof window !== 'undefined' &&
    typeof document !== 'undefined' &&
    typeof Blob !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  ) {
    try {
      const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return { ok: true, uri: url, filename };
    } catch (err) {
      return {
        ok: false,
        filename,
        error: err instanceof Error ? err.message : 'Failed to trigger browser download.',
      };
    }
  }

  // Native iOS / Android via expo-file-system SDK 58 + expo-sharing
  try {
    const FileSystem = await import('expo-file-system');
    const Sharing = await import('expo-sharing');

    const file = new FileSystem.File(FileSystem.Paths.cache, filename);
    file.create({ overwrite: true });
    await file.write(content);

    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(file.uri, {
        mimeType,
        dialogTitle,
      });
    }

    return { ok: true, uri: file.uri, filename };
  } catch (err) {
    return {
      ok: false,
      filename,
      error: err instanceof Error ? err.message : 'Failed to export file.',
    };
  }
}

export async function exportBackupFile(
  snapshot: DatabaseSnapshot,
  options?: { password?: string; filename?: string },
): Promise<{ ok: boolean; uri?: string; filename: string; error?: string }> {
  const dateTag = new Date().toISOString().slice(0, 10);
  const ext = options?.password?.trim() ? 'pochette.enc.json' : 'pochette.json';
  const filename = options?.filename ?? `pochette-backup-${dateTag}.${ext}`;
  const content = serializeBackup(snapshot, { password: options?.password });

  return exportTextFile({
    content,
    filename,
    mimeType: 'application/json',
    dialogTitle: 'Export Pochette Backup',
  });
}

export async function exportCsvFile(
  transactions: readonly Transaction[],
  accounts: readonly Account[],
  categories: readonly Category[],
  filename?: string,
): Promise<{ ok: boolean; uri?: string; filename: string; error?: string }> {
  const dateTag = new Date().toISOString().slice(0, 10);
  const resolvedName = filename ?? `pochette-transactions-${dateTag}.csv`;
  const content = buildCsvExport(transactions, accounts, categories);

  return exportTextFile({
    content,
    filename: resolvedName,
    mimeType: 'text/csv',
    dialogTitle: 'Export Transactions CSV',
  });
}
