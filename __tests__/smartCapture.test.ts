/// <reference types="node" />
import { describe, expect, test } from '@jest/globals';
import { performance } from 'node:perf_hooks';
import { detectPayment } from '@/capture/detect';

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
      'Paid USD 12.33333 at Shop', 'Available balance USD 200', 'Used USD 12 on vacation',
      'Order confirmation USD 12 https://example.invalid', 'Payment failed USD 12',
    ]) expect(detectPayment(input, 'paste')).toBeNull();
    expect(detectPayment('Refunded USD 12 from Shop', 'paste')).toMatchObject({ direction: 'income', kind: 'refund' });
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
