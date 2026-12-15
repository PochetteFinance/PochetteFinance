/// <reference types="node" />
import { describe, expect, test } from '@jest/globals';
import { performance } from 'node:perf_hooks';
import { runInNewContext } from 'node:vm';
import { detectApplePayment, detectPayment, detectPaymentDraft, hasCaptureCurrency, paymentReferenceKey, possibleCrossSourceDuplicate, readAppleCapture, resolveCaptureDollar, sameCapturePayment, sameCaptureReference, suggestFields } from '@/capture/detect';
import type { Account, Category, Transaction } from '@/types/domain';

describe('Smart Capture extraction', () => {
  const receipt = [
    'Subject: Welcome to Gemini Pro — Your subscription is active',
    'Preview Text: Your account is upgraded and AI research tools are unlocked.',
    'Body:', 'Hi Alex,', 'Your Gemini Pro subscription is now active on your account (alex.mercer@example.com).',
    'Billing Summary', 'Plan: Gemini Pro (Monthly)', 'Amount Paid: $19.99', 'Next Billing Date: January 15, 2027',
    'Order ID: #GP-849201', 'What’s Unlocked', 'AI Price Researcher: Scan live listings and verify lower prices automatically.',
    'Priority Speed: Faster processing and expanded daily limits.', 'Saved History: Access past searches and price-drop alerts anytime.',
    'Open App: https://app.pricescout-demo.com',
    'Need to update your payment method or cancel? Manage your plan anytime here: https://app.pricescout-demo.com/billing',
    '— PriceScout Team',
  ].join('\n\n');

  test('captures the paid Gemini receipt and masks the debit card digits', () => {
    const draft = detectPaymentDraft(receipt, 'paste')!;
    expect(draft).toMatchObject({ direction: 'expense', kind: 'payment', merchant: 'Gemini Pro', currency: '$', amount: '19.99' });
    expect(resolveCaptureDollar(draft, 'USD')).toMatchObject({ amountMinor: 1999 });
    expect(paymentReferenceKey(receipt)).toBe('receipt-v1\ngemini pro\nGP-849201');
    expect(JSON.stringify(draft)).not.toMatch(/example\.com|GP-849201|2027|https/);
    expect(detectPayment('Your Platinum Debit USD 5277****4733 has been accepted for USD 4.99 at GOOGLE *GOOGLE ONE MO UNTAIN VIEW US on 15/12/26 06:29:11', 'paste'))
      .toMatchObject({ currency: 'USD', amountMinor: 499, merchant: 'GOOGLE *GOOGLE ONE MO UNTAIN VIEW US' });
  });

  test.each([
    'Welcome to Gemini Pro! ✅\nYour subscription is now active.\nPlan: Gemini Pro (Monthly)\nAmount: $15\nNext Billing: January 15, 2027',
    'Welcome to Gemini Pro — Your subscription is active',
    'Billing Summary\nPlan: Gemini Pro (Monthly)\nAmount Paid: $19.99\nAmount: $15',
    'Billing Summary\nPlan: Gemini Pro (Monthly)\nAmount Paid: $19.99\nTotal Paid: CAD 19.99',
    'Billing Summary\nPlan: Gemini Pro (Monthly)\nAmount Paid: $19.99\nStatus: Refunded',
    'Billing Summary\nPlan: Gemini Pro (Monthly)\nAmount Paid: $19.99\nYou will be charged on January 15',
    'Billing Summary\nPlan: Gemini Pro (Monthly)\nAmount Paid: USD 0.00',
    'Billing Summary\nPlan: Gemini Pro (Monthly)\nAmount Paid: $19.99 to $29.99',
    'Billing Summary\nPlan: Gemini Pro (Monthly)\nAmount Paid: USD\n19.99',
    'Platinum debit USD 5277****4733 has been accepted for USD 4.99 but payment failed',
  ])('does not draft an unpaid, ambiguous or truncated message: %s', input => {
    expect(detectPaymentDraft(input, 'shared')).toBeNull();
  });

  test('works across CRLF and repeated fields, including iOS dollar review', () => {
    const instant = 1797242400000;
    const message = receipt.replace(/\n/g, '\r\n') + '\r\nTotal Paid: $19.99';
    const draft = detectApplePayment({ origin: 'ios-email', message }, instant)!;
    expect(draft).toMatchObject({ merchant: 'Gemini Pro', amount: '19.99', currency: '$' });
    expect(readAppleCapture(JSON.stringify(draft), instant)).toMatchObject(draft);
    expect(readAppleCapture(JSON.stringify({ ...draft, amountMinor: 1999 }), instant)).toBeNull();
    const referenceHash = 'b'.repeat(64);
    expect(sameCaptureReference({ ...draft, referenceHash }, {
      ...resolveCaptureDollar(draft, 'USD')!, referenceHash, source: 'paste',
    })).toBe(true);
    expect(sameCaptureReference({ ...draft, referenceHash }, { ...draft, referenceHash, amount: '15' })).toBe(false);
  });

  test('bare dollars require a currency choice and a payment cue', () => {
    const input = 'I paid for a Mazda3 18,500$';
    const draft = detectPaymentDraft(input, 'notification')!;
    expect(draft).toMatchObject({ amount: '18500', currency: '$' });
    expect(hasCaptureCurrency(draft)).toBe(false);
    expect(resolveCaptureDollar(draft, 'CAD')).toMatchObject({ amountMinor: 1850000, currency: 'CAD' });
    expect(detectPaymentDraft('Paid $ 18500', 'notification')).toMatchObject({ amount: '18500', currency: '$' });
    expect(detectPayment(input, 'notification')).toBeNull();
    expect(detectPaymentDraft('Mazda3 18500$', 'notification')).toBeNull();
    expect(detectPaymentDraft('Purchase declined $25', 'notification')).toBeNull();
    expect(detectPaymentDraft('Paid CA$25', 'notification')).toMatchObject({ currency: 'CAD', amountMinor: 2500 });
  });

  test('the bundled Shortcuts detector runs the shared rules without React Native', () => {
    const { buildDetector } = require('../plugins/smartCaptureDetector.js');
    const sandbox: { pochetteDetectApplePayment?: typeof detectApplePayment } = {};
    runInNewContext(buildDetector(process.cwd()), sandbox);
    const instant = Date.parse('2026-12-14T10:00:00Z');
    const input = {
      origin: 'ios-notification', title: 'Payment approved', message: 'Paid USD 12.50 at Example Shop',
      sourceApp: 'Example Bank',
    };
    expect(sandbox.pochetteDetectApplePayment?.(input, instant)).toEqual(detectApplePayment(input, instant));
    expect(sandbox.pochetteDetectApplePayment?.(input, instant)).toMatchObject({
      source: 'ios-notification', amountMinor: 1250, currency: 'USD', merchant: 'Example Shop', sourceApp: 'Example Bank',
    });
  });

  test('accepts eligible Shortcut trigger inputs and rejects ambiguity and redacted notification text', () => {
    const instant = 1797242400000;
    const payment = { title: 'Paid USD 12.50', message: 'Paid USD 12.50 at Example Shop', origin: 'ios-notification' };
    expect(detectApplePayment(payment, instant)).toMatchObject({ amountMinor: 1250, merchant: 'Example Shop' });
    expect(detectApplePayment({ ...payment, title: 'Paid USD 20' }, instant)).toBeNull();
    expect(detectApplePayment({ ...payment, subtitle: 'Declined payment' }, instant)).toBeNull();
    expect(detectApplePayment({ ...payment, subtitle: 'Ｐｅｎｄｉｎｇ' }, instant)).toBeNull();
    expect(detectApplePayment({ ...payment, title: 'Card alert', message: 'Your card has been charged USD 12.50 at Example Shop' }, instant))
      .toMatchObject({ amountMinor: 1250, merchant: 'Example Shop' });
    expect(detectApplePayment({ ...payment, title: 'Alert', message: 'Open your bank app' }, instant)).toBeNull();
    expect(detectApplePayment({ ...payment, title: '', message: 'Your OTP is 1234 for USD 12' }, instant)).toBeNull();
    for (const origin of ['ios-message', 'ios-email']) {
      expect(detectApplePayment({ origin, message: 'Refunded USD 12.50 from Example Shop' }, instant))
        .toMatchObject({ source: origin, direction: 'income' });
    }
    expect(detectApplePayment({ origin: 'ios-apple-pay', amount: '12,50', currency: 'EUR', merchant: 'Example Shop' }, instant))
      .toMatchObject({ amountMinor: 1250, source: 'ios-apple-pay', direction: 'expense' });
    expect(detectApplePayment({ origin: 'ios-apple-pay', amount: '12.50', currency: '$' }, instant)).toBeNull();
  });

  test('validates persisted candidates and distinguishes a cross-source warning from an exact match', () => {
    const instant = 1797242400000;
    const a = detectApplePayment({ origin: 'ios-notification', message: 'Paid USD 12.50 at Example Shop' }, instant)!;
    const email = { ...a, source: 'ios-email' as const, receivedAt: instant + 60_000 };
    expect(readAppleCapture(JSON.stringify(a), instant)).toMatchObject(a);
    expect(readAppleCapture(JSON.stringify({ ...a, amountMinor: 5000 }), instant)).toBeNull();
    expect(readAppleCapture(JSON.stringify(a), instant + 49 * 60 * 60 * 1000)).toBeNull();
    expect(possibleCrossSourceDuplicate(a, email)).toBe(true);
    expect(possibleCrossSourceDuplicate(a, { ...a, receivedAt: instant + 60_000 })).toBe(false);
    expect(possibleCrossSourceDuplicate(a, { ...email, receivedAt: instant + 10 * 60_000 })).toBe(false);
    expect(sameCaptureReference(a, email)).toBe(false);
    const referenceHash = 'a'.repeat(64);
    expect(sameCaptureReference({ ...a, referenceHash }, { ...email, referenceHash })).toBe(true);
    expect(sameCaptureReference({ ...a, referenceHash }, { ...email, referenceHash, amountMinor: 1600 })).toBe(false);
    expect(sameCapturePayment(a, { ...a, receivedAt: instant + 60_000 })).toBe(true);
    expect(sameCapturePayment(a, { ...a, receivedAt: instant + 11 * 60_000 })).toBe(false);
    expect(sameCapturePayment(a, { ...a, amount: '15', amountMinor: 1500 })).toBe(false);
    expect(sameCapturePayment(a, { ...a, merchant: 'Other Shop' })).toBe(false);
    const bareDollar = detectPaymentDraft('Paid $12.50 at Example Shop', 'notification', instant)!;
    expect(sameCapturePayment(bareDollar, { ...a, source: 'notification', receivedAt: instant + 30_000 })).toBe(true);
  });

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
