/**
 * Deterministic monetization & referral state machine mirroring the Postgres
 * constraints and atomic RPCs in `003_monetization_and_referrals.sql`.
 *
 * Used for pure business-rule verification and concurrency/idempotency testing
 * (launch offer cap, referral setup reward uniqueness, 6/rolling-year paid
 * reward cap, out-of-order & duplicate billing webhooks, refund/chargeback
 * reversals, and temporary Plus + paid subscription interaction).
 */

import {
  PRO_LAUNCH_CAP,
  REFERRAL_PAID_REWARD_ANNUAL_CAP,
  REFERRAL_SETUP_REWARD_DAYS,
  REFERRAL_SIGNUP_ATTRIBUTION_WINDOW_HOURS,
  type OfferCampaignId,
  type PaidPlanTier,
  type PlanTier,
} from './catalog';
import type { VerifiedBillingEvent } from './billingAdapter';

export interface EngineEntitlement {
  userId: string;
  tier: PlanTier;
  status: 'inactive' | 'active' | 'expired' | 'revoked';
  hasPlusLifetime: boolean;
  willRenew: boolean;
  expiresAtMs: number | null;
  lastEventAtMs: number | null;
}

export interface EngineGrant {
  idempotencyKey: string;
  userId: string;
  tier: PaidPlanTier;
  source: 'referral_setup' | 'referral_paid_reward' | 'promo';
  status: 'active' | 'expired' | 'revoked' | 'superseded';
  startsAtMs: number;
  expiresAtMs: number;
  sourceTransactionId?: string;
}

export interface EngineAttribution {
  inviteeUserId: string;
  inviterUserId: string;
  referralCode: string;
  attributedAtMs: number;
  setupRewardGrantedAtMs: number | null;
  paidConversionTxId: string | null;
  paidRewardGrantedAtMs: number | null;
}

export interface EngineRewardAuditEvent {
  idempotencyKey: string;
  inviterUserId: string;
  inviteeUserId: string;
  beneficiaryUserId: string;
  eventType:
    | 'attribution_created'
    | 'setup_reward_granted'
    | 'paid_reward_granted'
    | 'paid_reward_capped'
    | 'paid_reward_revoked';
  rewardTier?: PaidPlanTier;
  countsTowardAnnualCap: boolean;
  transactionId?: string;
  status: 'applied' | 'skipped' | 'revoked';
  createdAtMs: number;
}

export class MonetizationLedgerEngine {
  readonly billingConfigured: boolean;
  readonly launchCap: number;
  readonly referralCodes = new Map<string, string>(); // code -> userId
  readonly userCreatedAtMs = new Map<string, number>();
  readonly entitlements = new Map<string, EngineEntitlement>();
  readonly grants = new Map<string, EngineGrant>(); // idempotencyKey -> grant
  readonly attributions = new Map<string, EngineAttribution>(); // inviteeUserId -> attr
  readonly auditEvents = new Map<string, EngineRewardAuditEvent>(); // idempotencyKey -> evt
  readonly processedEventIds = new Set<string>();
  readonly launchRedemptions = new Map<
    string,
    { campaignId: OfferCampaignId; userId: string; txId: string; status: 'completed' | 'refunded' | 'charged_back' }
  >(); // txId -> record

  private lockChain: Promise<void> = Promise.resolve();

  constructor(options?: { billingConfigured?: boolean; launchCap?: number }) {
    this.billingConfigured = options?.billingConfigured ?? false;
    this.launchCap = options?.launchCap ?? PRO_LAUNCH_CAP;
  }

  /** Serializes critical sections to mirror Postgres `SELECT ... FOR UPDATE`. */
  private async withLock<T>(fn: () => T | Promise<T>): Promise<T> {
    let release!: () => void;
    const prev = this.lockChain;
    this.lockChain = new Promise<void>((resolve) => {
      release = resolve;
    });
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  registerUser(userId: string, referralCode: string, createdAtMs: number): void {
    this.referralCodes.set(referralCode.trim().toUpperCase(), userId);
    this.userCreatedAtMs.set(userId, createdAtMs);
  }

  getLaunchCompletedCount(campaignId: OfferCampaignId = 'pro_annual_launch'): number {
    let count = 0;
    for (const r of this.launchRedemptions.values()) {
      if (r.campaignId === campaignId && r.status === 'completed') count += 1;
    }
    return count;
  }

  getLaunchOfferDisplayPrice(
    userId: string,
    campaignId: OfferCampaignId = 'pro_annual_launch',
  ): {
    state: 'configured_awaiting_billing' | 'eligible' | 'cap_reached' | 'ineligible';
    annualPriceUsd: number;
  } {
    const standardPrice = 39.99;
    const launchPrice = 29.99;
    if (!this.billingConfigured) {
      return { state: 'configured_awaiting_billing', annualPriceUsd: standardPrice };
    }
    if (this.getLaunchCompletedCount(campaignId) >= this.launchCap) {
      return { state: 'cap_reached', annualPriceUsd: standardPrice };
    }
    const existing = this.entitlements.get(userId);
    if (existing && (existing.tier !== 'free' || existing.hasPlusLifetime)) {
      return { state: 'ineligible', annualPriceUsd: standardPrice };
    }
    return { state: 'eligible', annualPriceUsd: launchPrice };
  }

  hasPlusLifetime(userId: string): boolean {
    return Boolean(this.entitlements.get(userId)?.hasPlusLifetime);
  }

  async claimReferral(params: {
    inviteeUserId: string;
    code: string;
    nowMs: number;
    signupWindowHours?: number;
  }): Promise<{ ok: boolean; code: string }> {
    return this.withLock(() => {
      const normalized = params.code.trim().toUpperCase();
      const existing = this.attributions.get(params.inviteeUserId);
      if (existing) {
        return {
          ok: existing.referralCode === normalized,
          code: 'already_attributed',
        };
      }

      const inviterUserId = this.referralCodes.get(normalized);
      if (!inviterUserId) return { ok: false, code: 'invalid_code' };
      if (inviterUserId === params.inviteeUserId) return { ok: false, code: 'self_referral' };

      const createdAt = this.userCreatedAtMs.get(params.inviteeUserId);
      const windowMs =
        (params.signupWindowHours ?? REFERRAL_SIGNUP_ATTRIBUTION_WINDOW_HOURS) * 3_600_000;
      if (createdAt !== undefined && params.nowMs > createdAt + windowMs) {
        return { ok: false, code: 'window_expired' };
      }

      this.attributions.set(params.inviteeUserId, {
        inviteeUserId: params.inviteeUserId,
        inviterUserId,
        referralCode: normalized,
        attributedAtMs: params.nowMs,
        setupRewardGrantedAtMs: null,
        paidConversionTxId: null,
        paidRewardGrantedAtMs: null,
      });

      const key = `attribution:${params.inviteeUserId}`;
      this.auditEvents.set(key, {
        idempotencyKey: key,
        inviterUserId,
        inviteeUserId: params.inviteeUserId,
        beneficiaryUserId: params.inviteeUserId,
        eventType: 'attribution_created',
        countsTowardAnnualCap: false,
        status: 'applied',
        createdAtMs: params.nowMs,
      });

      return { ok: true, code: 'attributed' };
    });
  }

  async completeFirstWalletSetup(params: {
    inviteeUserId: string;
    walletId: string;
    nowMs: number;
  }): Promise<{ rewardGranted: boolean; reason: string }> {
    return this.withLock(() => {
      if (!params.walletId.trim()) return { rewardGranted: false, reason: 'wallet_required' };
      const attr = this.attributions.get(params.inviteeUserId);
      if (!attr) return { rewardGranted: false, reason: 'no_attribution' };
      if (attr.setupRewardGrantedAtMs !== null) {
        return { rewardGranted: false, reason: 'already_claimed' };
      }
      if (attr.inviterUserId === params.inviteeUserId) {
        return { rewardGranted: false, reason: 'self_referral' };
      }

      attr.setupRewardGrantedAtMs = params.nowMs;
      const expiresAtMs = params.nowMs + REFERRAL_SETUP_REWARD_DAYS * 86_400_000;

      const inviteeKey = `referral_setup:${params.inviteeUserId}:invitee`;
      const inviterKey = `referral_setup:${params.inviteeUserId}:inviter`;

      this.grants.set(inviteeKey, {
        idempotencyKey: inviteeKey,
        userId: params.inviteeUserId,
        tier: 'plus',
        source: 'referral_setup',
        status: 'active',
        startsAtMs: params.nowMs,
        expiresAtMs,
      });
      this.grants.set(inviterKey, {
        idempotencyKey: inviterKey,
        userId: attr.inviterUserId,
        tier: 'plus',
        source: 'referral_setup',
        status: 'active',
        startsAtMs: params.nowMs,
        expiresAtMs,
      });

      this.auditEvents.set(`setup_evt:${params.inviteeUserId}:invitee`, {
        idempotencyKey: `setup_evt:${params.inviteeUserId}:invitee`,
        inviterUserId: attr.inviterUserId,
        inviteeUserId: params.inviteeUserId,
        beneficiaryUserId: params.inviteeUserId,
        eventType: 'setup_reward_granted',
        rewardTier: 'plus',
        countsTowardAnnualCap: false,
        status: 'applied',
        createdAtMs: params.nowMs,
      });
      this.auditEvents.set(`setup_evt:${params.inviteeUserId}:inviter`, {
        idempotencyKey: `setup_evt:${params.inviteeUserId}:inviter`,
        inviterUserId: attr.inviterUserId,
        inviteeUserId: params.inviteeUserId,
        beneficiaryUserId: attr.inviterUserId,
        eventType: 'setup_reward_granted',
        rewardTier: 'plus',
        countsTowardAnnualCap: false,
        status: 'applied',
        createdAtMs: params.nowMs,
      });

      return { rewardGranted: true, reason: 'granted' };
    });
  }

  async processBillingEvent(
    event: VerifiedBillingEvent,
    nowMs = Date.now(),
  ): Promise<{ processed: boolean; outcome: string }> {
    return this.withLock(() => {
      if (!this.billingConfigured) {
        return { processed: false, outcome: 'billing_not_configured' };
      }
      if (this.processedEventIds.has(event.providerEventId)) {
        return { processed: false, outcome: 'duplicate_event' };
      }

      const eventTs = Date.parse(event.eventTimestampIso);
      const existing = this.entitlements.get(event.userId);
      if (existing?.lastEventAtMs !== null && existing?.lastEventAtMs !== undefined && eventTs < existing.lastEventAtMs) {
        this.processedEventIds.add(event.providerEventId);
        return { processed: false, outcome: 'ignored_out_of_order' };
      }

      this.processedEventIds.add(event.providerEventId);

      if (event.isSandbox) {
        return { processed: true, outcome: 'ignored_sandbox' };
      }

      const tier: PlanTier =
        event.internalProductId === 'pochette_pro_monthly' ||
        event.internalProductId === 'pochette_pro_yearly' ||
        event.internalProductId === 'pochette_pro_addon_monthly' ||
        event.internalProductId === 'pochette_pro_addon_yearly'
          ? 'pro'
          : event.internalProductId === 'pochette_plus_monthly' ||
              event.internalProductId === 'pochette_plus_yearly' ||
              event.internalProductId === 'pochette_plus_lifetime'
            ? 'plus'
            : 'free';

      const isLifetime = event.internalProductId === 'pochette_plus_lifetime';
      const isProAddon =
        event.internalProductId === 'pochette_pro_addon_monthly' ||
        event.internalProductId === 'pochette_pro_addon_yearly';

      // Pro add-on requires verified Plus Lifetime ownership.
      if (
        (event.eventType === 'initial_purchase' || event.eventType === 'renewal') &&
        isProAddon &&
        !existing?.hasPlusLifetime
      ) {
        return { processed: false, outcome: 'ineligible_missing_plus_lifetime' };
      }

      if ((event.eventType === 'initial_purchase' || event.eventType === 'renewal') && tier !== 'free') {
        const hasPlusLifetime = Boolean(existing?.hasPlusLifetime || isLifetime);
        this.entitlements.set(event.userId, {
          userId: event.userId,
          tier: isLifetime ? 'plus' : tier,
          status: 'active',
          hasPlusLifetime,
          willRenew: !isLifetime,
          expiresAtMs: isLifetime ? null : event.expiresAtIso ? Date.parse(event.expiresAtIso) : null,
          lastEventAtMs: eventTs,
        });

        // Launch offer cap enforcement (completed eligible production purchases only)
        const matchingLaunchCampaign: OfferCampaignId | null =
          event.offerCampaignId === 'pro_annual_launch' && event.internalProductId === 'pochette_pro_yearly'
            ? 'pro_annual_launch'
            : event.offerCampaignId === 'plus_lifetime_launch' && event.internalProductId === 'pochette_plus_lifetime'
              ? 'plus_lifetime_launch'
              : null;

        if (event.eventType === 'initial_purchase' && matchingLaunchCampaign) {
          const alreadyRedeemedByUser = Array.from(this.launchRedemptions.values()).some(
            (r) =>
              r.campaignId === matchingLaunchCampaign &&
              r.userId === event.userId &&
              r.status === 'completed',
          );
          if (
            !alreadyRedeemedByUser &&
            !this.launchRedemptions.has(event.transactionId) &&
            this.getLaunchCompletedCount(matchingLaunchCampaign) < this.launchCap
          ) {
            this.launchRedemptions.set(event.transactionId, {
              campaignId: matchingLaunchCampaign,
              userId: event.userId,
              txId: event.transactionId,
              status: 'completed',
            });
          }
        }

        // Paid referral conversion reward (1 month of inviter's current paid plan, capped at 6 / rolling 12m)
        if (event.eventType === 'initial_purchase') {
          const attr = this.attributions.get(event.userId);
          if (attr && attr.paidConversionTxId === null && attr.inviterUserId !== event.userId) {
            const windowStartMs = nowMs - 365 * 86_400_000;
            let usedInWindow = 0;
            for (const ae of this.auditEvents.values()) {
              if (
                ae.inviterUserId === attr.inviterUserId &&
                ae.countsTowardAnnualCap &&
                ae.status === 'applied' &&
                ae.createdAtMs > windowStartMs &&
                ae.createdAtMs <= nowMs
              ) {
                usedInWindow += 1;
              }
            }

            const inviterEnt = this.entitlements.get(attr.inviterUserId);
            const rewardTier: PaidPlanTier =
              inviterEnt?.status === 'active' && inviterEnt.tier === 'pro' ? 'pro' : 'plus';

            attr.paidConversionTxId = event.transactionId;
            attr.paidRewardGrantedAtMs = nowMs;

            const grantKey = `referral_paid:${event.transactionId}`;
            const evtKey = `paid_evt:${event.transactionId}`;
            if (usedInWindow < REFERRAL_PAID_REWARD_ANNUAL_CAP) {
              this.grants.set(grantKey, {
                idempotencyKey: grantKey,
                userId: attr.inviterUserId,
                tier: rewardTier,
                source: 'referral_paid_reward',
                status: 'active',
                startsAtMs: nowMs,
                expiresAtMs: nowMs + 30 * 86_400_000,
                sourceTransactionId: event.transactionId,
              });
              this.auditEvents.set(evtKey, {
                idempotencyKey: evtKey,
                inviterUserId: attr.inviterUserId,
                inviteeUserId: event.userId,
                beneficiaryUserId: attr.inviterUserId,
                eventType: 'paid_reward_granted',
                rewardTier,
                countsTowardAnnualCap: true,
                transactionId: event.transactionId,
                status: 'applied',
                createdAtMs: nowMs,
              });
            } else {
              this.auditEvents.set(evtKey, {
                idempotencyKey: evtKey,
                inviterUserId: attr.inviterUserId,
                inviteeUserId: event.userId,
                beneficiaryUserId: attr.inviterUserId,
                eventType: 'paid_reward_capped',
                rewardTier,
                countsTowardAnnualCap: false,
                transactionId: event.transactionId,
                status: 'skipped',
                createdAtMs: nowMs,
              });
            }
          }
        }
      } else if (event.eventType === 'refund' || event.eventType === 'chargeback') {
        const keepLifetime = Boolean(existing?.hasPlusLifetime && !isLifetime);
        this.entitlements.set(event.userId, {
          userId: event.userId,
          tier: keepLifetime ? 'plus' : 'free',
          status: keepLifetime ? 'active' : 'revoked',
          hasPlusLifetime: keepLifetime,
          willRenew: false,
          expiresAtMs: keepLifetime ? null : nowMs,
          lastEventAtMs: eventTs,
        });

        const launchRec = this.launchRedemptions.get(event.transactionId);
        if (launchRec && launchRec.status === 'completed') {
          launchRec.status = event.eventType === 'chargeback' ? 'charged_back' : 'refunded';
        }

        for (const grant of this.grants.values()) {
          if (grant.source === 'referral_paid_reward' && grant.sourceTransactionId === event.transactionId) {
            grant.status = 'revoked';
          }
        }
        for (const ae of this.auditEvents.values()) {
          if (ae.transactionId === event.transactionId && ae.eventType === 'paid_reward_granted') {
            ae.status = 'revoked';
          }
        }
      } else if (event.eventType === 'cancellation' && existing) {
        existing.willRenew = false;
        existing.lastEventAtMs = eventTs;
      } else if (event.eventType === 'expiration' && existing) {
        existing.status = existing.hasPlusLifetime ? 'active' : 'expired';
        existing.tier = existing.hasPlusLifetime ? 'plus' : 'free';
        existing.expiresAtMs = existing.hasPlusLifetime ? null : existing.expiresAtMs;
        existing.willRenew = false;
        existing.lastEventAtMs = eventTs;
      }

      return { processed: true, outcome: 'processed' };
    });
  }

  getEffectiveTier(userId: string, nowMs = Date.now()): PlanTier {
    let tier: PlanTier = 'free';
    const ent = this.entitlements.get(userId);
    if (ent) {
      if (ent.status === 'active' && (ent.expiresAtMs === null || ent.expiresAtMs > nowMs)) {
        if (ent.tier === 'pro') return 'pro';
        if (ent.tier === 'plus') tier = 'plus';
      } else if (ent.hasPlusLifetime) {
        // When a Pro add-on expires by wall-clock time, permanent Plus Lifetime remains!
        tier = 'plus';
      }
    }
    for (const g of this.grants.values()) {
      if (g.userId === userId && g.status === 'active' && g.expiresAtMs > nowMs) {
        if (g.tier === 'pro') return 'pro';
        if (g.tier === 'plus') tier = 'plus';
      }
    }
    return tier;
  }
}
