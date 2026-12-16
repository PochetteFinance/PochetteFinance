import AsyncStorage from '@react-native-async-storage/async-storage';

export const AI_DAILY_LIMIT = 15;
const STORAGE_KEY = 'pochette.ai_daily_quota.v1';

export interface DailyAiQuota {
  day: string;
  used: number;
  limit: number;
  remaining: number;
}

function utcDayKey(nowMs = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function buildQuota(day: string, used: number): DailyAiQuota {
  const clamped = Math.max(0, Math.min(AI_DAILY_LIMIT, Math.floor(used)));
  return {
    day,
    used: clamped,
    limit: AI_DAILY_LIMIT,
    remaining: Math.max(0, AI_DAILY_LIMIT - clamped),
  };
}

export async function getDailyAiQuota(nowMs = Date.now()): Promise<DailyAiQuota> {
  const today = utcDayKey(nowMs);
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return buildQuota(today, 0);
    const parsed = JSON.parse(raw) as { day?: unknown; used?: unknown };
    if (parsed.day !== today || typeof parsed.used !== 'number' || !Number.isFinite(parsed.used)) {
      return buildQuota(today, 0);
    }
    return buildQuota(today, parsed.used);
  } catch {
    return buildQuota(today, 0);
  }
}

export async function recordCloudAiRequest(nowMs = Date.now()): Promise<DailyAiQuota> {
  const current = await getDailyAiQuota(nowMs);
  const next = buildQuota(current.day, current.used + 1);
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ day: next.day, used: next.used }));
  } catch {
    // Non-fatal; quota still enforced server-side.
  }
  return next;
}

export async function markDailyAiQuotaExhausted(nowMs = Date.now()): Promise<DailyAiQuota> {
  const today = utcDayKey(nowMs);
  const next = buildQuota(today, AI_DAILY_LIMIT);
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ day: next.day, used: next.used }));
  } catch {
    // Non-fatal.
  }
  return next;
}
