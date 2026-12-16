export const DEFAULT_AI_DAILY_LIMIT = 15;
const MAX_DAILY_ENTRIES = 10_000;

export interface DailyLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
}

export function createDailyLimiter(defaultLimit = DEFAULT_AI_DAILY_LIMIT) {
  const dailyBuckets = new Map<string, { day: string; count: number }>();

  return (userId: string, envLimit?: string, nowMs = Date.now()): DailyLimitResult => {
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

    if (current.count >= limit || (!existing && dailyBuckets.size >= MAX_DAILY_ENTRIES)) {
      return { allowed: false, limit, remaining: 0 };
    }

    current.count += 1;
    dailyBuckets.set(userId, current);
    return { allowed: true, limit, remaining: Math.max(0, limit - current.count) };
  };
}
