import type { PurchasesStoreProduct } from 'react-native-purchases';

export const billingIntervals = ['month', 'year'] as const;
export type BillingInterval = (typeof billingIntervals)[number];
export const paidPlans = ['plus', 'pro'] as const;
export type PaidPlan = (typeof paidPlans)[number];

export type SubscriptionPrice = {
  price: string;
  amountMicros: number;
  currency: string;
};

const microsPerUnit = 1_000_000;

function previewPrice(amount: number): SubscriptionPrice {
  const currency = 'USD';
  return {
    price: new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount),
    amountMicros: Math.round(amount * microsPerUnit),
    currency,
  };
}

export const previewPrices = {
  plus: { month: previewPrice(2.99), year: previewPrice(29.99) },
  pro: { month: previewPrice(4.99), year: previewPrice(49.99) },
};

export function monthlyEquivalent(yearly: SubscriptionPrice, locale?: string): string | undefined {
  if (!/^[A-Z]{3}$/.test(yearly.currency) || !Number.isSafeInteger(yearly.amountMicros) || yearly.amountMicros <= 0) {
    return undefined;
  }
  return new Intl.NumberFormat(locale, { style: 'currency', currency: yearly.currency })
    .format(yearly.amountMicros / (12 * microsPerUnit));
}

export function yearlySavings(monthly?: SubscriptionPrice, yearly?: SubscriptionPrice, locale?: string) {
  if (!monthly || !yearly || !/^[A-Z]{3}$/.test(monthly.currency) || monthly.currency !== yearly.currency) return;
  const monthlyForYear = monthly.amountMicros * 12;
  const annualAmount = yearly.amountMicros;
  if (!Number.isSafeInteger(monthlyForYear) || !Number.isSafeInteger(annualAmount) || annualAmount <= 0 || annualAmount >= monthlyForYear) return;

  const formatter = new Intl.NumberFormat(locale, { style: 'currency', currency: monthly.currency });
  const savings = formatter.format((monthlyForYear - annualAmount) / microsPerUnit);
  return savings === formatter.format(0) ? undefined : savings;
}

export function yearlySavingsPercent(monthly?: SubscriptionPrice, yearly?: SubscriptionPrice): number | undefined {
  if (!monthly || !yearly || !/^[A-Z]{3}$/.test(monthly.currency) || monthly.currency !== yearly.currency) return;
  const monthlyForYear = monthly.amountMicros * 12;
  const annualAmount = yearly.amountMicros;
  if (!Number.isSafeInteger(monthlyForYear) || !Number.isSafeInteger(annualAmount) || annualAmount <= 0 || annualAmount >= monthlyForYear) return;

  const pct = Math.round(((monthlyForYear - annualAmount) / monthlyForYear) * 100);
  return pct >= 1 ? pct : undefined;
}

type StoreProduct = Pick<PurchasesStoreProduct, 'subscriptionPeriod' | 'priceString' | 'price' | 'currencyCode' | 'defaultOption' | 'introPrice'>;

export function subscriptionOffer(interval: BillingInterval, product: StoreProduct, iosEligible: boolean) {
  const option = product.defaultOption;
  const recurringPrice = option?.fullPricePhase?.price;
  const period = option?.fullPricePhase?.billingPeriod.iso8601 ?? product.subscriptionPeriod;
  const price = recurringPrice?.formatted ?? product.priceString;
  if (period !== (interval === 'month' ? 'P1M' : 'P1Y') || !price || option?.introPhase) return null;

  const intro = product.introPrice;
  const trialPeriod = option
    ? option.freePhase?.billingPeriod.iso8601
    : iosEligible && intro?.price === 0 && intro.cycles === 1 ? intro.period : undefined;
  return {
    price,
    amountMicros: recurringPrice?.amountMicros ?? Math.round(product.price * microsPerUnit),
    currency: recurringPrice?.currencyCode ?? product.currencyCode,
    trial: trialPeriod === 'P7D' || trialPeriod === 'P1W',
  };
}