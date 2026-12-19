import type { CurrencyInfo } from '@/types/domain';

export const CURRENCIES: Record<string, CurrencyInfo> = {
  USD: { code: 'USD', name: 'US Dollar', symbol: '$', minorUnitDigits: 2, symbolPosition: 'prefix' },
  LBP: { code: 'LBP', name: 'Lebanese Pound', symbol: 'LBP', minorUnitDigits: 0, symbolPosition: 'suffix' },
  EUR: { code: 'EUR', name: 'Euro', symbol: '€', minorUnitDigits: 2, symbolPosition: 'prefix' },
  GBP: { code: 'GBP', name: 'British Pound', symbol: '£', minorUnitDigits: 2, symbolPosition: 'prefix' },
  AED: { code: 'AED', name: 'UAE Dirham', symbol: 'AED', minorUnitDigits: 2, symbolPosition: 'suffix' },
  SAR: { code: 'SAR', name: 'Saudi Riyal', symbol: 'SAR', minorUnitDigits: 2, symbolPosition: 'suffix' },
  CAD: { code: 'CAD', name: 'Canadian Dollar', symbol: 'CA$', minorUnitDigits: 2, symbolPosition: 'prefix' },
  CHF: { code: 'CHF', name: 'Swiss Franc', symbol: 'CHF', minorUnitDigits: 2, symbolPosition: 'prefix' },
  AUD: { code: 'AUD', name: 'Australian Dollar', symbol: 'A$', minorUnitDigits: 2, symbolPosition: 'prefix' },
  JPY: { code: 'JPY', name: 'Japanese Yen', symbol: '¥', minorUnitDigits: 0, symbolPosition: 'prefix' },
  TRY: { code: 'TRY', name: 'Turkish Lira', symbol: '₺', minorUnitDigits: 2, symbolPosition: 'prefix' },
  EGP: { code: 'EGP', name: 'Egyptian Pound', symbol: 'EGP', minorUnitDigits: 2, symbolPosition: 'suffix' },
  JOD: { code: 'JOD', name: 'Jordanian Dinar', symbol: 'JOD', minorUnitDigits: 3, symbolPosition: 'suffix' },
  KWD: { code: 'KWD', name: 'Kuwaiti Dinar', symbol: 'KWD', minorUnitDigits: 3, symbolPosition: 'suffix' },
  MYR: { code: 'MYR', name: 'Malaysian Ringgit', symbol: 'RM', minorUnitDigits: 2, symbolPosition: 'prefix' },
};

export const FEATURED_CURRENCIES: readonly string[] = ['USD', 'LBP', 'EUR', 'GBP', 'AED', 'SAR'];

export const ALL_CURRENCY_LIST: CurrencyInfo[] = Object.values(CURRENCIES);

export function getCurrencyInfo(code: string): CurrencyInfo {
  const upper = code.toUpperCase();
  return (
    CURRENCIES[upper] ?? {
      code: upper,
      name: upper,
      symbol: upper,
      minorUnitDigits: 2,
      symbolPosition: 'suffix',
    }
  );
}
