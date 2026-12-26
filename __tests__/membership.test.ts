import { canSyncMembership, canUseProMembership, setMembershipBillingEnabled, useMembershipStore } from '../src/membership/access';
import { expect, jest, test } from '@jest/globals';
import { monthlyEquivalent, previewPrices, subscriptionOffer, yearlySavings } from '../src/membership/offer';
import { membershipGate } from '../supabase/functions/_shared/membership';
import { computeModelCooldownMs, createDailyLimiter, createDailyQuota, DEFAULT_AI_DAILY_LIMIT } from '../supabase/functions/_shared/rateLimit';

const monthly = {
  subscriptionPeriod: 'P1M', priceString: '€3,99', defaultOption: null, price: 3.99, currencyCode: 'EUR',
  introPrice: { price: 0, period: 'P1W', cycles: 1 },
} as unknown as Parameters<typeof subscriptionOffer>[1];

test('only an eligible seven day offer advertises a trial', () => {
  expect(subscriptionOffer('month', monthly, true)).toMatchObject({ price: '€3,99', trial: true });
  expect(subscriptionOffer('month', monthly, false)?.trial).toBe(false);
  expect(subscriptionOffer('month', { ...monthly, subscriptionPeriod: 'P1Y' }, true)).toBeNull();
  expect(subscriptionOffer('year', { ...monthly, subscriptionPeriod: 'P1Y', priceString: '$39.99' }, true)).toMatchObject({ price: '$39.99', trial: true });
  expect(subscriptionOffer('year', monthly, true)).toBeNull();
  expect(subscriptionOffer('month', { ...monthly, introPrice: null }, true)?.trial).toBe(false);
});

test('Play displays the actual recurring price after a free offer', () => {
  const defaultOption = {
    freePhase: { billingPeriod: { iso8601: 'P7D' } },
    fullPricePhase: { billingPeriod: { iso8601: 'P1M' }, price: { formatted: '$4.99', amountMicros: 4_990_000, currencyCode: 'USD' } },
  } as unknown as typeof monthly.defaultOption;
  expect(subscriptionOffer('month', { ...monthly, defaultOption }, false)).toMatchObject({ price: '$4.99', trial: true });
  expect(subscriptionOffer('year', { ...monthly, defaultOption }, false)).toBeNull();
});

test('annual monthly equivalents use the annual total and format the store currency', () => {
  expect(monthlyEquivalent(previewPrices.plus.year, 'en-US')).toBe('$1.67');
  expect(monthlyEquivalent(previewPrices.pro.year, 'en-US')).toBe('$3.33');
  expect(monthlyEquivalent({ ...previewPrices.pro.year, currency: 'JPY', amountMicros: 12_000_000_000 }, 'en-US')).toBe('¥1,000');
});

test('annual savings compare twelve monthly payments against the yearly price in the same currency', () => {
  expect(yearlySavings(previewPrices.plus.month, previewPrices.plus.year, 'en-US')).toBe('$15.89');
  expect(yearlySavings(previewPrices.pro.month, previewPrices.pro.year, 'en-US')).toBe('$19.89');
  expect(yearlySavings(previewPrices.plus.month, { ...previewPrices.plus.year, currency: 'EUR' })).toBeUndefined();
  expect(yearlySavings(previewPrices.plus.month, { ...previewPrices.plus.year, amountMicros: 50_000_000 })).toBeUndefined();
});

const config: Record<string, string> = {
  POCHETTE_REQUIRE_PLUS: 'true', RC_SECRET_KEY: 'secret', RC_PROJECT_ID: 'project',
  RC_PRO_ENTITLEMENT_ID: 'entlPro',
};

test('enforces daily AI request limit per user and resets on next UTC day', () => {
  expect(DEFAULT_AI_DAILY_LIMIT).toBe(15);
  const check = createDailyLimiter(15);
  const day1 = Date.UTC(2026, 11, 16, 10, 0, 0);
  const day2 = Date.UTC(2026, 11, 17, 0, 0, 1);

  for (let i = 0; i < 15; i += 1) {
    const res = check('user-1', undefined, day1);
    expect(res.allowed).toBe(true);
    expect(res.remaining).toBe(14 - i);
  }
  expect(check('user-1', undefined, day1)).toEqual({ allowed: false, limit: 15, remaining: 0 });
  // Different user has their own quota
  expect(check('user-2', undefined, day1)).toEqual({ allowed: true, limit: 15, remaining: 14 });
  // Resets on next UTC day
  expect(check('user-1', undefined, day2)).toEqual({ allowed: true, limit: 15, remaining: 14 });
});

test.each([
  ['entlPro', Date.now() + 3600000, 200],
  ['entlPro', 123, 403],
  ['entlPlus', null, 403],
  ['entlPro', undefined, 403],
] as const)('checks entitlement %s expiration %s', async (id, expiration, expected) => {
  const send = jest.fn(async (_url: RequestInfo | URL, _options?: RequestInit) =>
    Response.json({ items: [{ entitlement_id: id, expires_at: expiration }] }));
  expect(await membershipGate(k => config[k], send)('owner')).toBe(expected);
  expect(send.mock.calls[0][0]).toBe('https://api.revenuecat.com/v2/projects/project/customers/owner/active_entitlements');
});

test('outages and incomplete configuration deny paid access after rollout', async () => {
  const send = jest.fn(async () => { throw new Error('offline'); });
  expect(await membershipGate(k => config[k], send)('owner')).toBe(503);
  expect(await membershipGate(k => k === 'POCHETTE_REQUIRE_PLUS' ? 'true' : undefined, send)('owner')).toBe(503);
  expect(await membershipGate(() => undefined, send)('owner')).toBe(200);
  expect(send).toHaveBeenCalledTimes(1);
});

test('caches active Pro entitlement within TTL and never caches 403', async () => {
  const sendActive = jest.fn(async () =>
    Response.json({ items: [{ entitlement_id: 'entlPro', expires_at: Date.now() + 3600000 }] }));
  const gate = membershipGate(k => config[k], sendActive);
  expect(await gate('owner')).toBe(200);
  expect(await gate('owner')).toBe(200);
  expect(sendActive).toHaveBeenCalledTimes(1);

  const sendDenied = jest.fn(async () => Response.json({ items: [] }));
  const deniedGate = membershipGate(k => config[k], sendDenied);
  expect(await deniedGate('owner')).toBe(403);
  expect(await deniedGate('owner')).toBe(403);
  expect(sendDenied).toHaveBeenCalledTimes(2);
});

test('enforces daily AI request limit per user and resets on next UTC day', () => {
  expect(DEFAULT_AI_DAILY_LIMIT).toBe(15);
  const check = createDailyLimiter(15);
  const day1 = Date.UTC(2026, 11, 16, 10, 0, 0);
  const day2 = Date.UTC(2026, 11, 17, 0, 0, 1);

  for (let i = 0; i < 15; i += 1) {
    const res = check('user-1', undefined, day1);
    expect(res.allowed).toBe(true);
    expect(res.remaining).toBe(14 - i);
  }
  expect(check('user-1', undefined, day1)).toEqual({ allowed: false, limit: 15, remaining: 0 });
  // Different user has their own quota
  expect(check('user-2', undefined, day1)).toEqual({ allowed: true, limit: 15, remaining: 14 });
  // Resets on next UTC day
  expect(check('user-1', undefined, day2)).toEqual({ allowed: true, limit: 15, remaining: 14 });
});

test.each([
  ['free', false, false],
  ['plus', true, false],
  ['pro', true, true],
] as const)('applies %s access when billing is enabled', (tier, sync, pro) => {
  const previous = useMembershipStore.getState().info;
  try {
    setMembershipBillingEnabled(true);
    const active = tier === 'free' ? {} : { [tier]: {} };
    const info = { entitlements: { active } } as NonNullable<typeof previous>;
    useMembershipStore.setState({ info });
    expect(canSyncMembership()).toBe(sync);
    expect(canUseProMembership()).toBe(pro);
  } finally {
    useMembershipStore.setState({ info: previous });
    setMembershipBillingEnabled(false);
  }
});

test('createDailyQuota separates peek from consume so failed calls do not burn quota', () => {
  const quota = createDailyQuota(2);
  const day = Date.UTC(2026, 11, 16, 10, 0, 0);

  expect(quota.peek('u1', undefined, day)).toEqual({ allowed: true, limit: 2, remaining: 2 });
  expect(quota.peek('u1', undefined, day)).toEqual({ allowed: true, limit: 2, remaining: 2 });
  expect(quota.consume('u1', undefined, day)).toEqual({ allowed: true, limit: 2, remaining: 1 });
  expect(quota.peek('u1', undefined, day)).toEqual({ allowed: true, limit: 2, remaining: 1 });
  expect(quota.consume('u1', undefined, day)).toEqual({ allowed: true, limit: 2, remaining: 0 });
  expect(quota.peek('u1', undefined, day)).toEqual({ allowed: false, limit: 2, remaining: 0 });
});

test('computeModelCooldownMs caps 429 cooldown with jitter instead of 60s lockouts', () => {
  const now = Date.UTC(2026, 11, 16, 10, 0, 0);
  expect(computeModelCooldownMs(429, null, now, () => 0)).toBe(8_000);
  expect(computeModelCooldownMs(429, null, now, () => 0.5)).toBe(9_000);
  expect(computeModelCooldownMs(429, '120', now, () => 0)).toBe(15_000);
  expect(computeModelCooldownMs(429, '2', now, () => 0)).toBe(2_000);
  expect(computeModelCooldownMs(503, null, now, () => 0)).toBe(3_000);
  expect(computeModelCooldownMs(404, null, now, () => 0.9)).toBe(300_000);
});

