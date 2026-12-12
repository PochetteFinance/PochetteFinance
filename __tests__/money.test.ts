/// <reference types="jest" />
import type { ExchangeRate } from '@/types/domain';
import {
  convertMinorAmount,
  formatMoney,
  minorFactor,
  minorToMajorNumber,
  parseAmountToMinor,
  resolveExchangeRate,
} from '@/utils/money';

describe('Money & Multi-Currency Engine', () => {
  test('minorFactor returns exact powers of 10 per currency minor digits', () => {
    expect(minorFactor('USD')).toBe(100);
    expect(minorFactor('EUR')).toBe(100);
    expect(minorFactor('LBP')).toBe(1);
    expect(minorFactor('JPY')).toBe(1);
    expect(minorFactor('KWD')).toBe(1000);
    expect(minorFactor('JOD')).toBe(1000);
  });

  test('parseAmountToMinor parses decimals without floating-point drift', () => {
    expect(parseAmountToMinor('0.10', 'USD')).toBe(10);
    expect(parseAmountToMinor('0.20', 'USD')).toBe(20);
    expect(parseAmountToMinor('19.99', 'USD')).toBe(1999);
    expect(parseAmountToMinor('1,234.56', 'USD')).toBe(123456);
    expect(parseAmountToMinor('895,000', 'LBP')).toBe(895000);
    expect(parseAmountToMinor('12.345', 'KWD')).toBe(12345);
    expect(parseAmountToMinor('-50.25', 'USD', false)).toBeNull();
    expect(parseAmountToMinor('-50.25', 'USD', true)).toBe(-5025);
    expect(parseAmountToMinor('abc', 'USD')).toBeNull();
    expect(parseAmountToMinor('', 'USD')).toBeNull();
  });

  test('minorToMajorNumber converts cleanly', () => {
    expect(minorToMajorNumber(1250, 'USD')).toBe(12.5);
    expect(minorToMajorNumber(895000, 'LBP')).toBe(895000);
    expect(minorToMajorNumber(1500, 'KWD')).toBe(1.5);
  });

  test('convertMinorAmount handles cross-decimal currencies and rejects missing/invalid rates', () => {
    // 89,500 LBP -> USD at 1 / 89500 = $1.00 = 100 cents
    expect(convertMinorAmount(89_500, 'LBP', 'USD', 1 / 89_500)).toBe(100);
    // $10.00 (1000 cents) -> LBP at 89500 = 895,000 LBP
    expect(convertMinorAmount(1000, 'USD', 'LBP', 89_500)).toBe(895_000);
    // Same currency always returns exact minor units even if rate is null
    expect(convertMinorAmount(5555, 'USD', 'USD', null)).toBe(5555);
    // Missing or invalid rate MUST return null (never fabricate!)
    expect(convertMinorAmount(89_500, 'LBP', 'USD', null)).toBeNull();
    expect(convertMinorAmount(89_500, 'LBP', 'USD', undefined)).toBeNull();
    expect(convertMinorAmount(89_500, 'LBP', 'USD', 0)).toBeNull();
    expect(convertMinorAmount(89_500, 'LBP', 'USD', -10)).toBeNull();
  });

  test('resolveExchangeRate supports direct, inverse, triangulation via USD, and returns null when absent', () => {
    const rates: ExchangeRate[] = [
      {
        id: 'fx_1',
        fromCurrency: 'USD',
        toCurrency: 'LBP',
        rate: 89_500,
        rateDate: '2026-12-10',
        source: 'manual',
        updatedAt: '2026-12-10T10:00:00.000Z',
      },
      {
        id: 'fx_2',
        fromCurrency: 'EUR',
        toCurrency: 'USD',
        rate: 1.08,
        rateDate: '2026-12-10',
        source: 'manual',
        updatedAt: '2026-12-10T10:00:00.000Z',
      },
    ];

    // Direct
    const direct = resolveExchangeRate('USD', 'LBP', rates);
    expect(direct?.rate).toBe(89_500);

    // Inverse
    const inverse = resolveExchangeRate('LBP', 'USD', rates);
    expect(inverse?.rate).toBeCloseTo(1 / 89_500, 10);

    // Triangulation EUR -> USD -> LBP
    const tri = resolveExchangeRate('EUR', 'LBP', rates);
    expect(tri?.rate).toBeCloseTo(1.08 * 89_500, 2);

    // Missing currency pair MUST return null (never assume a hardcoded rate)
    expect(resolveExchangeRate('GBP', 'USD', rates)).toBeNull();
    expect(resolveExchangeRate('USD', 'LBP', [])).toBeNull();
  });

  test('formatMoney formats currencies, signs, compact notation, and privacy masking', () => {
    expect(formatMoney(123456, 'USD')).toBe('$1,234.56');
    expect(formatMoney(-40000, 'USD')).toBe('−$400.00');
    expect(formatMoney(5000, 'USD', { showSign: true })).toBe('+$50.00');
    expect(formatMoney(895000, 'LBP')).toBe('895,000 LBP');
    expect(formatMoney(1250000, 'USD', { compact: true })).toBe('$12.5K');
    expect(formatMoney(125000, 'USD', { masked: true })).toBe('$••••');
    expect(formatMoney(895000, 'LBP', { masked: true })).toBe('•••• LBP');
  });
});
