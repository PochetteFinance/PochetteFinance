export const DEFAULT_AI_DAILY_LIMIT = 15;
const MAX_DAILY_ENTRIES = 10_000;

export interface DailyLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
}

export interface DailyQuota {
  peek: (userId: string, envLimit?: string, nowMs?: number) => DailyLimitResult;
  consume: (userId: string, envLimit?: string, nowMs?: number) => DailyLimitResult;
}

export function createDailyQuota(defaultLimit = DEFAULT_AI_DAILY_LIMIT): DailyQuota {
  const dailyBuckets = new Map<string, { day: string; count: number }>();

  const resolve = (userId: string, envLimit?: string, nowMs = Date.now()) => {
    const parsed = Number(envLimit);
    const limit = Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : defaultLimit;
    const today = new Date(nowMs).toISOString().slice(0, 10);

    if (dailyBuckets.size >= MAX_DAILY_ENTRIES) {
      for (const [id, entry] of dailyBuckets) {
        if (entry.day !== today) dailyBuckets.delete(id);
      }
    }

    const existing = dailyBuckets.get(userId);
    const current = existing && existing.day === today ? existing : { day: today, count: 0 };
    const blocked = current.count >= limit || (!existing && dailyBuckets.size >= MAX_DAILY_ENTRIES);
    return { limit, current, blocked };
  };

  return {
    peek(userId: string, envLimit?: string, nowMs = Date.now()): DailyLimitResult {
      const { limit, current, blocked } = resolve(userId, envLimit, nowMs);
      if (blocked) {
        return { allowed: false, limit, remaining: 0 };
      }
      return { allowed: true, limit, remaining: Math.max(0, limit - current.count) };
    },
    consume(userId: string, envLimit?: string, nowMs = Date.now()): DailyLimitResult {
      const { limit, current, blocked } = resolve(userId, envLimit, nowMs);
      if (blocked) {
        return { allowed: false, limit, remaining: 0 };
      }
      current.count += 1;
      dailyBuckets.set(userId, current);
      return { allowed: true, limit, remaining: Math.max(0, limit - current.count) };
    },
  };
}

export function createDailyLimiter(defaultLimit = DEFAULT_AI_DAILY_LIMIT) {
  return createDailyQuota(defaultLimit).consume;
}

/**
 * Computes a short, capped, jittered model cooldown duration in milliseconds so
 * a single transient 429 doesn't lock out an entire isolate for 60s or cause a
 * synchronized thundering herd when the cooldown expires.
 */
export function computeModelCooldownMs(
  statusCode: number,
  retryAfterHeader: string | null,
  nowMs = Date.now(),
  random = Math.random,
): number {
  if (statusCode === 404) {
    return 300_000;
  }

  let parsedMs = 0;
  const trimmed = retryAfterHeader?.trim() ?? '';
  if (trimmed) {
    if (/^\d+$/.test(trimmed)) {
      parsedMs = Number(trimmed) * 1000;
    } else {
      const ts = Date.parse(trimmed);
      if (Number.isFinite(ts) && ts > nowMs) {
        parsedMs = ts - nowMs;
      }
    }
  }

  if (statusCode === 429) {
    const base = parsedMs > 0 ? parsedMs : 8_000;
    const clamped = Math.min(15_000, Math.max(1_000, base));
    return clamped + Math.floor(random() * 2_000);
  }

  const base = parsedMs > 0 ? parsedMs : 3_000;
  const clamped = Math.min(10_000, Math.max(1_000, base));
  return clamped + Math.floor(random() * 1_000);
}
