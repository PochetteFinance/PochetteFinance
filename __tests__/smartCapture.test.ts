/// <reference types="node" />
import { describe, expect, test } from '@jest/globals';
import { performance } from 'node:perf_hooks';
import { detectPayment, suggestFields } from '@/capture/detect';
import type { Account, Category, Transaction } from '@/types/domain';

describe('Smart Capture extraction', () => {
  test('localizes currency amounts and ignores balances', () => {
    expect(detectPayment('Paid USD 1,234.56 at Amazon. Available balance USD 333.40', 'paste')).toMatchObject({
      amountMinor: 123456, currency: 'USD', direction: 'expense', merchant: 'Amazon',
    });
    expect(detectPayment('Paiement effectué 1 234,56 EUR chez Monoprix.', 'paste')).toMatchObject({
      amountMinor: 123456, currency: 'EUR', direction: 'expense', merchant: 'Monoprix',
    });
    expect(detectPayment('تم الدفع LBP ١٢٥٬٠٠٠ لدى متجر', 'paste')).toMatchObject({
      amountMinor: 125000, currency: 'LBP', merchant: 'متجر',
    });
  });

  test('rejects uncertain amounts, unsafe and unsettled events', () => {
    for (const input of [
      'Paid $12 at Shop', 'Paid USD 12 and EUR 14 at Shop', 'Paid JOD 1,250 at Shop',
      'Pending authorization USD 12', 'Purchase declined USD 15', 'OTP 123456 for payment USD 50',
      'Purchase reversed USD 12', 'Unpaid order confirmation USD 12', 'Paid USD -12 at Shop',
      'Paid USD 12.33333 at Shop', 'Paid USD 12.50 \u2013 15.50', 'Available balance USD 200', 'Used USD 12 on vacation',
      'Order confirmation USD 12 https://example.invalid', 'Payment failed USD 12',
    ]) expect(detectPayment(input, 'paste')).toBeNull();
    expect(detectPayment('Refunded USD 12 from Shop', 'paste')).toMatchObject({ direction: 'income', kind: 'refund' });
  });

  test('fills a linked wallet and existing category without inventing financial fields', () => {
    const receipt = detectPayment('Paid USD 12.50 at Spotify', 'notification')!;
    const accounts = [
      { id: 'bank', currencyCode: 'USD' },
      { id: 'cash', currencyCode: 'USD' },
      { id: 'lbp', currencyCode: 'LBP' },
      { id: 'archived', currencyCode: 'USD', isArchived: true },
    ] as Account[];
    const categories = [{ id: 'subscriptions', kind: 'expense', name: 'Subscriptions' }] as Category[];
    expect(suggestFields(receipt, accounts, categories, [], 'bank')).toMatchObject({ accountId: 'bank', categoryId: 'subscriptions' });
    for (const invalid of ['lbp', 'archived', 'removed', undefined]) {
      expect(suggestFields(receipt, accounts, [], [], invalid)).toMatchObject({ accountId: '', categoryId: null });
    }
    const history = [{ accountId: 'cash', currencyCode: 'USD', type: 'expense', merchant: 'Spotify', categoryId: 'subscriptions' }] as Transaction[];
    expect(suggestFields(receipt, accounts, categories, history)).toMatchObject({ accountId: 'cash', categoryId: 'subscriptions' });
    const mixed = [...history, { ...history[0], accountId: 'bank' }];
    expect(suggestFields(receipt, accounts, categories, mixed).accountId).toBe('');
  });

  test('uses consistent saved payments from the same app and asks when wallets disagree', () => {
    const candidate = { ...detectPayment('Paid USD 22 at New Store', 'notification')!, sourceApp: 'com.bank.android' };
    const accounts = [
      { id: 'bank', currencyCode: 'USD' },
      { id: 'cash', currencyCode: 'USD' },
    ] as Account[];
    const transactions = [
      { id: 'receipt-1', accountId: 'bank', currencyCode: 'USD', type: 'expense', merchant: 'Bakery' },
      { id: 'receipt-2', accountId: 'bank', currencyCode: 'USD', type: 'expense', merchant: 'Market' },
    ] as Transaction[];
    const evidence = transactions.map(tx => ({ sourceApp: 'com.bank.android', transactionId: tx.id }));
    const suggest = (history = transactions, observations = evidence, wallet?: string) =>
      suggestFields(candidate, accounts, [], history, wallet, observations).accountId;
    expect(suggest()).toBe('bank');
    expect(suggest(transactions, evidence.slice(0, 1))).toBe('');
    expect(suggest(transactions, [...evidence.slice(0, 1), { ...evidence[1], sourceApp: 'com.other' }])).toBe('');
    expect(suggest([transactions[0], { ...transactions[1], currencyCode: 'LBP' }])).toBe('');
    expect(suggest([transactions[0], { ...transactions[1], deletedAt: '2026-12-01' }])).toBe('');
    expect(suggest([transactions[0], { ...transactions[1], accountId: 'cash' }])).toBe('');
    expect(suggest(transactions, evidence, 'cash')).toBe('cash');
  });

  test('synthetic benchmark holds out whole phrase families', () => {
    const families = [
      { split: 'development', kind: 'expense', render: (n: number) => `Paid USD ${n}.50 at Amazon. Available balance USD 800` },
      { split: 'development', kind: null, render: (n: number) => `Purchase declined USD ${n}.50` },
      { split: 'development', kind: null, render: (n: number) => `Verification code 025195 for purchase USD ${n}.50` },
      { split: 'validation', kind: 'expense', render: (n: number) => `Paiement effectué ${n},50 EUR chez Monoprix.` },
      { split: 'validation', kind: null, render: (n: number) => `Pending authorization USD ${n}.50 at Museum` },
      { split: 'validation', kind: null, render: (n: number) => `Compare available balance EUR ${n}.50` },
      { split: 'held-out', kind: 'income', render: (n: number) => `Refunded USD ${n}.50 from Target` },
      { split: 'held-out', kind: 'expense', render: (n: number) => `تم الدفع USD ${n}.50 لدى متجر` },
      { split: 'held-out', kind: 'income', render: (n: number) => `Salary deposit USD ${n}.50` },
      { split: 'held-out', kind: null, render: (n: number) => `Payment successful USD ${n}.50 but reversed` },
      { split: 'held-out', kind: null, render: (n: number) => `Get this offer for POC USD ${n}.50` },
      { split: 'held-out', kind: null, render: (n: number) => `Received USD ${n}.50 or EUR ${n}.50` },
    ];
    const results = [];
    for (const split of ['development', 'validation', 'held-out']) {
      let fp = 0, fn = 0, tp = 0, tn = 0, baselineFp = 0, baselineFn = 0, correctEntities = 0;
      const samples: number[] = [];
      for (const family of families.filter(item => item.split === split)) {
        for (let i = 1; i <= 100; i++) {
          const message = family.render(i);
          const start = performance.now();
          const result = detectPayment(message, 'paste');
          samples.push(performance.now() - start);
          const basic = /(?:USD|EUR)\s+\d+[.,]\d+/.test(message);
          if (basic && !family.kind) baselineFp++;
          if (!basic && family.kind) baselineFn++;
          if (result && family.kind) {
            tp++;
            if (result.amountMinor === i * 100 + 50 && result.direction === family.kind &&
              result.currency === (split === 'validation' ? 'EUR' : 'USD')) correctEntities++;
          } else if (result) fp++;
          else if (family.kind) fn++;
          else tn++;
        }
      }
      samples.sort((a, b) => a - b);
      results.push({ split, tp, tn, fp, fn, baselineFp, baselineFn, correctEntities,
        medianMs: samples[Math.floor(samples.length * .5)].toFixed(4),
        p95Ms: samples[Math.floor(samples.length * .95)].toFixed(4) });
      expect({ fp, fn, correctEntities }).toEqual({ fp: 0, fn: 0, correctEntities: tp });
    }
    console.info('Smart Capture synthetic benchmark', JSON.stringify(results));
  });
});
