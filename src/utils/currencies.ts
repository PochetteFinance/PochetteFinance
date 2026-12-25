import type { CurrencyInfo } from '@/types/domain';

export const CURRENCIES: Record<string, CurrencyInfo> = {
  // Featured / top currencies
  USD: { code: 'USD', name: 'US Dollar', symbol: '$', minorUnitDigits: 2, symbolPosition: 'prefix' },
  EUR: { code: 'EUR', name: 'Euro', symbol: '€', minorUnitDigits: 2, symbolPosition: 'prefix' },
  LBP: { code: 'LBP', name: 'Lebanese Pound', symbol: 'LBP', minorUnitDigits: 0, symbolPosition: 'suffix' },
  GBP: { code: 'GBP', name: 'British Pound', symbol: '£', minorUnitDigits: 2, symbolPosition: 'prefix' },
  AED: { code: 'AED', name: 'UAE Dirham', symbol: 'AED', minorUnitDigits: 2, symbolPosition: 'suffix' },
  SAR: { code: 'SAR', name: 'Saudi Riyal', symbol: 'SAR', minorUnitDigits: 2, symbolPosition: 'suffix' },

  // Major global & MENA / regional currencies
  CAD: { code: 'CAD', name: 'Canadian Dollar', symbol: 'CA$', minorUnitDigits: 2, symbolPosition: 'prefix' },
  CHF: { code: 'CHF', name: 'Swiss Franc', symbol: 'CHF', minorUnitDigits: 2, symbolPosition: 'prefix' },
  AUD: { code: 'AUD', name: 'Australian Dollar', symbol: 'A$', minorUnitDigits: 2, symbolPosition: 'prefix' },
  JPY: { code: 'JPY', name: 'Japanese Yen', symbol: '¥', minorUnitDigits: 0, symbolPosition: 'prefix' },
  TRY: { code: 'TRY', name: 'Turkish Lira', symbol: '₺', minorUnitDigits: 2, symbolPosition: 'prefix' },
  EGP: { code: 'EGP', name: 'Egyptian Pound', symbol: 'EGP', minorUnitDigits: 2, symbolPosition: 'suffix' },
  JOD: { code: 'JOD', name: 'Jordanian Dinar', symbol: 'JOD', minorUnitDigits: 3, symbolPosition: 'suffix' },
  KWD: { code: 'KWD', name: 'Kuwaiti Dinar', symbol: 'KWD', minorUnitDigits: 3, symbolPosition: 'suffix' },
  QAR: { code: 'QAR', name: 'Qatari Riyal', symbol: 'QAR', minorUnitDigits: 2, symbolPosition: 'suffix' },
  BHD: { code: 'BHD', name: 'Bahraini Dinar', symbol: 'BHD', minorUnitDigits: 3, symbolPosition: 'suffix' },
  OMR: { code: 'OMR', name: 'Omani Rial', symbol: 'OMR', minorUnitDigits: 3, symbolPosition: 'suffix' },
  MAD: { code: 'MAD', name: 'Moroccan Dirham', symbol: 'MAD', minorUnitDigits: 2, symbolPosition: 'suffix' },
  TND: { code: 'TND', name: 'Tunisian Dinar', symbol: 'TND', minorUnitDigits: 3, symbolPosition: 'suffix' },
  DZD: { code: 'DZD', name: 'Algerian Dinar', symbol: 'DZD', minorUnitDigits: 2, symbolPosition: 'suffix' },
  IQD: { code: 'IQD', name: 'Iraqi Dinar', symbol: 'IQD', minorUnitDigits: 0, symbolPosition: 'suffix' },
  SYP: { code: 'SYP', name: 'Syrian Pound', symbol: 'SYP', minorUnitDigits: 0, symbolPosition: 'suffix' },

  // Europe
  SEK: { code: 'SEK', name: 'Swedish Krona', symbol: 'kr', minorUnitDigits: 2, symbolPosition: 'suffix' },
  NOK: { code: 'NOK', name: 'Norwegian Krone', symbol: 'kr', minorUnitDigits: 2, symbolPosition: 'suffix' },
  DKK: { code: 'DKK', name: 'Danish Krone', symbol: 'kr', minorUnitDigits: 2, symbolPosition: 'suffix' },
  PLN: { code: 'PLN', name: 'Polish Zloty', symbol: 'zł', minorUnitDigits: 2, symbolPosition: 'suffix' },
  CZK: { code: 'CZK', name: 'Czech Koruna', symbol: 'Kč', minorUnitDigits: 2, symbolPosition: 'suffix' },
  HUF: { code: 'HUF', name: 'Hungarian Forint', symbol: 'Ft', minorUnitDigits: 0, symbolPosition: 'suffix' },
  RON: { code: 'RON', name: 'Romanian Leu', symbol: 'lei', minorUnitDigits: 2, symbolPosition: 'suffix' },
  BGN: { code: 'BGN', name: 'Bulgarian Lev', symbol: 'лв', minorUnitDigits: 2, symbolPosition: 'suffix' },
  UAH: { code: 'UAH', name: 'Ukrainian Hryvnia', symbol: '₴', minorUnitDigits: 2, symbolPosition: 'prefix' },
  RUB: { code: 'RUB', name: 'Russian Ruble', symbol: '₽', minorUnitDigits: 2, symbolPosition: 'suffix' },

  // Asia-Pacific
  CNY: { code: 'CNY', name: 'Chinese Yuan', symbol: '¥', minorUnitDigits: 2, symbolPosition: 'prefix' },
  HKD: { code: 'HKD', name: 'Hong Kong Dollar', symbol: 'HK$', minorUnitDigits: 2, symbolPosition: 'prefix' },
  SGD: { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$', minorUnitDigits: 2, symbolPosition: 'prefix' },
  INR: { code: 'INR', name: 'Indian Rupee', symbol: '₹', minorUnitDigits: 2, symbolPosition: 'prefix' },
  PKR: { code: 'PKR', name: 'Pakistani Rupee', symbol: 'Rs', minorUnitDigits: 2, symbolPosition: 'prefix' },
  KRW: { code: 'KRW', name: 'South Korean Won', symbol: '₩', minorUnitDigits: 0, symbolPosition: 'prefix' },
  TWD: { code: 'TWD', name: 'New Taiwan Dollar', symbol: 'NT$', minorUnitDigits: 2, symbolPosition: 'prefix' },
  THB: { code: 'THB', name: 'Thai Baht', symbol: '฿', minorUnitDigits: 2, symbolPosition: 'prefix' },
  MYR: { code: 'MYR', name: 'Malaysian Ringgit', symbol: 'RM', minorUnitDigits: 2, symbolPosition: 'prefix' },
  IDR: { code: 'IDR', name: 'Indonesian Rupiah', symbol: 'Rp', minorUnitDigits: 0, symbolPosition: 'prefix' },
  PHP: { code: 'PHP', name: 'Philippine Peso', symbol: '₱', minorUnitDigits: 2, symbolPosition: 'prefix' },
  VND: { code: 'VND', name: 'Vietnamese Dong', symbol: '₫', minorUnitDigits: 0, symbolPosition: 'suffix' },
  NZD: { code: 'NZD', name: 'New Zealand Dollar', symbol: 'NZ$', minorUnitDigits: 2, symbolPosition: 'prefix' },

  // Americas
  BRL: { code: 'BRL', name: 'Brazilian Real', symbol: 'R$', minorUnitDigits: 2, symbolPosition: 'prefix' },
  MXN: { code: 'MXN', name: 'Mexican Peso', symbol: 'MX$', minorUnitDigits: 2, symbolPosition: 'prefix' },
  ARS: { code: 'ARS', name: 'Argentine Peso', symbol: 'ARS', minorUnitDigits: 2, symbolPosition: 'prefix' },
  CLP: { code: 'CLP', name: 'Chilean Peso', symbol: 'CLP', minorUnitDigits: 0, symbolPosition: 'prefix' },
  COP: { code: 'COP', name: 'Colombian Peso', symbol: 'COP', minorUnitDigits: 0, symbolPosition: 'prefix' },
  PEN: { code: 'PEN', name: 'Peruvian Sol', symbol: 'S/', minorUnitDigits: 2, symbolPosition: 'prefix' },

  // Africa
  ZAR: { code: 'ZAR', name: 'South African Rand', symbol: 'R', minorUnitDigits: 2, symbolPosition: 'prefix' },
  NGN: { code: 'NGN', name: 'Nigerian Naira', symbol: '₦', minorUnitDigits: 2, symbolPosition: 'prefix' },
  KES: { code: 'KES', name: 'Kenyan Shilling', symbol: 'KSh', minorUnitDigits: 2, symbolPosition: 'prefix' },
  GHS: { code: 'GHS', name: 'Ghanaian Cedi', symbol: '₵', minorUnitDigits: 2, symbolPosition: 'prefix' },
};

export const FEATURED_CURRENCIES: readonly string[] = ['USD', 'EUR', 'LBP', 'GBP', 'AED', 'SAR'];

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
