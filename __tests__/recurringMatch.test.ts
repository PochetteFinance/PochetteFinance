import { describe, expect, it } from '@jest/globals';
import type { RecurringOccurrence, RecurringRule } from '@/types/domain';
import {
  detectNewSubscriptionSuggestion,
  diffCalendarDays,
  findMatchingRecurringRule,
  formatDueDeltaLabel,
} from '@/utils/recurringMatch';

function makeRule(overrides: Partial<RecurringRule> = {}): RecurringRule {
  return {
    id: 'rule_chatgpt',
    title: 'ChatGPT',
    type: 'expense',
    amountMinor: 2000,
    currencyCode: 'USD',
    categoryId: 'cat_subscriptions',
    accountId: 'acc_1',
    toAccountId: null,
    frequency: 'monthly',
    customIntervalDays: null,
    startDate: '2026-11-27',
    nextDueDate: '2026-12-27',
    endDate: null,
    isPaused: false,
    reminderDaysBefore: 2,
    isSubscription: true,
    notes: null,
    createdAt: '2026-11-27T00:00:00.000Z',
    updatedAt: '2026-11-27T00:00:00.000Z',
    deletedAt: null,
    version: 1,
    ...overrides,
  };
}

describe('recurringMatch', () => {
  describe('diffCalendarDays & formatDueDeltaLabel', () => {
    it('computes signed calendar day differences cleanly', () => {
      expect(diffCalendarDays('2026-12-27', '2026-12-27')).toBe(0);
      expect(diffCalendarDays('2026-12-25', '2026-12-27')).toBe(-2);
      expect(diffCalendarDays('2026-12-30', '2026-12-27')).toBe(3);
    });

    it('formats human-readable due labels', () => {
      expect(formatDueDeltaLabel(0)).toBe('Due today');
      expect(formatDueDeltaLabel(-1)).toBe('Due tomorrow');
      expect(formatDueDeltaLabel(-4)).toBe('Due in 4 days');
      expect(formatDueDeltaLabel(1)).toBe('1 day overdue');
      expect(formatDueDeltaLabel(5)).toBe('5 days overdue');
    });
  });

  describe('findMatchingRecurringRule', () => {
    it('matches bank merchant text to existing subscription rule on deadline and preselects it', () => {
      const rule = makeRule({ title: 'ChatGPT', amountMinor: 2000, nextDueDate: '2026-12-27' });
      const match = findMatchingRecurringRule({
        rules: [rule],
        occurrences: [],
        txType: 'expense',
        merchant: 'OPENAI *CHATGPT SUBSCR',
        amountMinor: 2000,
        currencyCode: 'USD',
        dateKey: '2026-12-27',
      });

      expect(match).not.toBeNull();
      expect(match?.rule.id).toBe('rule_chatgpt');
      expect(match?.dueDate).toBe('2026-12-27');
      expect(match?.daysFromDue).toBe(0);
      expect(match?.dueLabel).toBe('Due today');
      expect(match?.isNearDeadline).toBe(true);
    });

    it('matches slightly early or overdue payments with small price variance', () => {
      const rule = makeRule({ id: 'rule_netflix', title: 'Netflix', amountMinor: 1599, nextDueDate: '2026-12-27' });
      const early = findMatchingRecurringRule({
        rules: [rule],
        occurrences: [],
        txType: 'expense',
        merchant: 'NETFLIX.COM',
        amountMinor: 1699, // ~6% price bump
        currencyCode: 'USD',
        dateKey: '2026-12-25',
      });
      expect(early?.rule.id).toBe('rule_netflix');
      expect(early?.dueLabel).toBe('Due in 2 days');
      expect(early?.isNearDeadline).toBe(true);

      const overdue = findMatchingRecurringRule({
        rules: [rule],
        occurrences: [],
        txType: 'expense',
        merchant: 'Netflix',
        amountMinor: 1599,
        currencyCode: 'USD',
        dateKey: '2027-01-02',
      });
      expect(overdue?.rule.id).toBe('rule_netflix');
      expect(overdue?.dueLabel).toBe('6 days overdue');
      expect(overdue?.isNearDeadline).toBe(true);
    });

    it('rejects wildly different amounts or dates outside the deadline window', () => {
      const rule = makeRule({ title: 'ChatGPT', amountMinor: 2000, nextDueDate: '2026-12-27' });

      expect(
        findMatchingRecurringRule({
          rules: [rule],
          occurrences: [],
          txType: 'expense',
          merchant: 'OpenAI',
          amountMinor: 20000, // $200 vs $20
          currencyCode: 'USD',
          dateKey: '2026-12-27',
        }),
      ).toBeNull();

      expect(
        findMatchingRecurringRule({
          rules: [rule],
          occurrences: [],
          txType: 'expense',
          merchant: 'OpenAI',
          amountMinor: 2000,
          currencyCode: 'USD',
          dateKey: '2026-12-10', // 17 days too early
        }),
      ).toBeNull();
    });

    it('skips rules whose current dueDate is already confirmed or skipped', () => {
      const rule = makeRule({ nextDueDate: '2026-12-27' });
      const confirmedOccurrence: RecurringOccurrence = {
        id: 'occ_1',
        recurringId: rule.id,
        dueDate: '2026-12-27',
        status: 'confirmed',
        rescheduledTo: null,
        transactionId: 'tx_1',
        createdAt: '2026-12-27T01:00:00.000Z',
      };

      expect(
        findMatchingRecurringRule({
          rules: [rule],
          occurrences: [confirmedOccurrence],
          txType: 'expense',
          merchant: 'ChatGPT',
          amountMinor: 2000,
          currencyCode: 'USD',
          dateKey: '2026-12-27',
        }),
      ).toBeNull();
    });

    it('matches non-brand custom recurring rules like Gym or Rent by title tokens', () => {
      const gymRule = makeRule({
        id: 'rule_gym',
        title: 'Gold Gym Membership',
        amountMinor: 5000,
        nextDueDate: '2026-12-27',
        isSubscription: false,
      });

      const match = findMatchingRecurringRule({
        rules: [gymRule],
        occurrences: [],
        txType: 'expense',
        merchant: 'Gold Gym',
        amountMinor: 5000,
        currencyCode: 'USD',
        dateKey: '2026-12-27',
      });

      expect(match?.rule.id).toBe('rule_gym');
      expect(match?.isNearDeadline).toBe(true);
    });
  });

  describe('detectNewSubscriptionSuggestion', () => {
    it('recommends tracking known subscription brands like Spotify, Anghami, Shahid, ChatGPT', () => {
      expect(
        detectNewSubscriptionSuggestion({
          merchant: 'Spotify AB',
          txType: 'expense',
          existingRules: [],
        }),
      ).toEqual({
        brandLabel: 'Spotify',
        suggestedTitle: 'Spotify',
        suggestedFrequency: 'monthly',
      });

      expect(
        detectNewSubscriptionSuggestion({
          merchant: 'Anghami Plus',
          txType: 'expense',
          existingRules: [],
        }),
      ).toEqual({
        brandLabel: 'Anghami',
        suggestedTitle: 'Anghami',
        suggestedFrequency: 'monthly',
      });

      expect(
        detectNewSubscriptionSuggestion({
          merchant: 'Shahid VIP Annual Plan',
          txType: 'expense',
          existingRules: [],
        }),
      ).toEqual({
        brandLabel: 'Shahid',
        suggestedTitle: 'Shahid',
        suggestedFrequency: 'yearly',
      });
    });

    it('does NOT nag for one-off retail/delivery purchases on ambiguous brands', () => {
      expect(
        detectNewSubscriptionSuggestion({
          merchant: 'Uber Eats',
          txType: 'expense',
          existingRules: [],
        }),
      ).toBeNull();

      expect(
        detectNewSubscriptionSuggestion({
          merchant: 'Amazon',
          txType: 'expense',
          existingRules: [],
        }),
      ).toBeNull();

      expect(
        detectNewSubscriptionSuggestion({
          merchant: 'Toters',
          txType: 'expense',
          existingRules: [],
        }),
      ).toBeNull();
    });

    it('DOES recommend ambiguous brands when subscription signal or category is present', () => {
      expect(
        detectNewSubscriptionSuggestion({
          merchant: 'Amazon Prime Membership',
          txType: 'expense',
          existingRules: [],
        }),
      ).toEqual({
        brandLabel: 'Amazon Prime',
        suggestedTitle: 'Amazon Prime',
        suggestedFrequency: 'monthly',
      });

      expect(
        detectNewSubscriptionSuggestion({
          merchant: 'Apple',
          categoryId: 'cat_subscriptions',
          txType: 'expense',
          existingRules: [],
        }),
      ).toEqual({
        brandLabel: 'Apple',
        suggestedTitle: 'Apple',
        suggestedFrequency: 'monthly',
      });
    });

    it('does not recommend creating a duplicate if the brand is already tracked', () => {
      const existing = [makeRule({ title: 'ChatGPT' })];
      expect(
        detectNewSubscriptionSuggestion({
          merchant: 'OPENAI *CHATGPT',
          txType: 'expense',
          existingRules: existing,
        }),
      ).toBeNull();
    });
  });
});
