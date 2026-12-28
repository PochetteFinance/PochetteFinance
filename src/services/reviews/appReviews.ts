import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { getSupabaseClient, isSupabaseConfigured } from '@/services/sync/supabaseClient';
import { generateId } from '@/utils/id';

export type ReviewTopic = 'general' | 'design' | 'feature' | 'bug';

export interface AppReviewRecord {
  id: string;
  userId: string | null;
  rating: number;
  topic: ReviewTopic;
  title: string | null;
  comment: string;
  displayName: string | null;
  allowPublicTestimonial: boolean;
  screenshotPath: string | null;
  appVersion: string | null;
  platform: string | null;
  createdAt: string;
}

export interface ReviewScreenshotDraft {
  uri: string;
  base64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
}

export interface SubmitAppReviewInput {
  rating: number;
  topic: ReviewTopic;
  title?: string;
  comment: string;
  displayName?: string;
  allowPublicTestimonial?: boolean;
  screenshot?: ReviewScreenshotDraft | null;
}

export interface SubmitAppReviewResult {
  ok: boolean;
  review?: AppReviewRecord;
  error?: string;
}

const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;
const VALID_TOPICS = new Set<ReviewTopic>(['general', 'design', 'feature', 'bug']);

function decodeBase64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, '');
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const lookup = new Uint8Array(256);
  for (let i = 0; i < chars.length; i += 1) {
    lookup[chars.charCodeAt(i)] = i;
  }

  let padding = 0;
  if (clean.endsWith('==')) padding = 2;
  else if (clean.endsWith('=')) padding = 1;

  const byteLength = Math.floor((clean.length * 3) / 4) - padding;
  const bytes = new Uint8Array(Math.max(0, byteLength));

  let p = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const e1 = lookup[clean.charCodeAt(i)] ?? 0;
    const e2 = lookup[clean.charCodeAt(i + 1)] ?? 0;
    const e3 = lookup[clean.charCodeAt(i + 2)] ?? 0;
    const e4 = lookup[clean.charCodeAt(i + 3)] ?? 0;

    if (p < bytes.length) bytes[p++] = (e1 << 2) | (e2 >> 4);
    if (p < bytes.length) bytes[p++] = ((e2 & 15) << 4) | (e3 >> 2);
    if (p < bytes.length) bytes[p++] = ((e3 & 3) << 6) | e4;
  }
  return bytes;
}

function extensionForMime(mime: ReviewScreenshotDraft['mimeType']): string {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return 'jpg';
}

interface RawAppReviewRow {
  id: string;
  user_id: string | null;
  rating: number;
  topic: string;
  title: string | null;
  comment: string;
  display_name: string | null;
  allow_public_testimonial: boolean;
  screenshot_path: string | null;
  app_version: string | null;
  platform: string | null;
  created_at: string;
}

function mapReviewRow(row: RawAppReviewRow): AppReviewRecord {
  const topic: ReviewTopic = VALID_TOPICS.has(row.topic as ReviewTopic)
    ? (row.topic as ReviewTopic)
    : 'general';
  return {
    id: row.id,
    userId: row.user_id,
    rating: row.rating,
    topic,
    title: row.title,
    comment: row.comment,
    displayName: row.display_name,
    allowPublicTestimonial: Boolean(row.allow_public_testimonial),
    screenshotPath: row.screenshot_path,
    appVersion: row.app_version,
    platform: row.platform,
    createdAt: row.created_at,
  };
}

export async function pickReviewScreenshot(): Promise<
  | { status: 'picked'; draft: ReviewScreenshotDraft }
  | { status: 'canceled' }
  | { status: 'permission' }
  | { status: 'error'; message: string }
> {
  try {
    const picker = await import('expo-image-picker');
    if (Platform.OS !== 'web') {
      let perm = await picker.getMediaLibraryPermissionsAsync();
      if (!perm.granted && perm.canAskAgain) {
        perm = await picker.requestMediaLibraryPermissionsAsync();
      }
      if (!perm.granted) return { status: 'permission' };
    }

    const result = await picker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.78,
      base64: true,
      exif: false,
    });

    if (result.canceled || !result.assets?.[0]) {
      return { status: 'canceled' };
    }

    const asset = result.assets[0];
    if (!asset.uri || !asset.base64) {
      return { status: 'error', message: 'Could not read that image. Try another screenshot.' };
    }

    const rawMime = (asset.mimeType ?? 'image/jpeg').toLowerCase();
    const mimeType: ReviewScreenshotDraft['mimeType'] =
      rawMime === 'image/png'
        ? 'image/png'
        : rawMime === 'image/webp'
          ? 'image/webp'
          : 'image/jpeg';

    const bytes = decodeBase64ToBytes(asset.base64);
    if (bytes.byteLength > MAX_SCREENSHOT_BYTES) {
      return { status: 'error', message: 'Screenshot is larger than 5 MB. Pick a smaller image.' };
    }

    return {
      status: 'picked',
      draft: {
        uri: asset.uri,
        base64: asset.base64,
        mimeType,
      },
    };
  } catch {
    return { status: 'error', message: 'Unable to open your photo library right now.' };
  }
}

export async function submitAppReview(
  input: SubmitAppReviewInput,
): Promise<SubmitAppReviewResult> {
  const rating = Math.round(input.rating);
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
    return { ok: false, error: 'Choose a rating between 1 and 5 stars.' };
  }

  const trimmedComment = input.comment.trim();
  if (!trimmedComment) {
    return { ok: false, error: 'Please write a short note about your experience.' };
  }
  if (trimmedComment.length > 2000) {
    return { ok: false, error: 'Keep your review under 2,000 characters.' };
  }

  if (!isSupabaseConfigured()) {
    return { ok: false, error: 'Cloud feedback service is not configured in this build.' };
  }

  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, error: 'Could not initialize cloud connection.' };
  }

  try {
    const sessionRes = await client.auth.getSession().catch(() => null);
    const userId = sessionRes?.data.session?.user?.id ?? null;

    let screenshotPath: string | null = null;
    if (input.screenshot && userId) {
      const bytes = decodeBase64ToBytes(input.screenshot.base64);
      if (bytes.byteLength > MAX_SCREENSHOT_BYTES) {
        return { ok: false, error: 'Screenshot exceeds the 5 MB limit.' };
      }
      const ext = extensionForMime(input.screenshot.mimeType);
      const storagePath = `${userId}/${generateId()}.${ext}`;
      const uploadRes = await client.storage
        .from('review-screenshots')
        .upload(storagePath, bytes, {
          contentType: input.screenshot.mimeType,
          upsert: false,
        });
      if (uploadRes.error) {
        return {
          ok: false,
          error: 'Could not upload screenshot. Check your connection or submit without an image.',
        };
      }
      screenshotPath = storagePath;
    }

    const appVersion = Constants.expoConfig?.version ?? '1.0.0';
    const platformLabel =
      Platform.OS === 'web'
        ? 'web'
        : `${Platform.OS} ${String(Platform.Version ?? '')}`.trim().slice(0, 40);

    const payload = {
      user_id: userId,
      rating,
      topic: VALID_TOPICS.has(input.topic) ? input.topic : 'general',
      title: input.title?.trim() ? input.title.trim().slice(0, 120) : null,
      comment: trimmedComment,
      display_name: input.displayName?.trim() ? input.displayName.trim().slice(0, 80) : null,
      allow_public_testimonial: Boolean(input.allowPublicTestimonial),
      screenshot_path: screenshotPath,
      app_version: appVersion,
      platform: platformLabel,
    };

    if (userId) {
      const { data, error } = await client
        .from('app_reviews')
        .insert(payload)
        .select('*')
        .single();
      if (error || !data) {
        return {
          ok: false,
          error: error?.message ?? 'Could not submit your review. Please try again.',
        };
      }
      return { ok: true, review: mapReviewRow(data as RawAppReviewRow) };
    }

    // Guest/anon insert is write-only (no SELECT policy for anon), so omit `.select()`
    const { error } = await client.from('app_reviews').insert(payload);
    if (error) {
      return {
        ok: false,
        error: error.message || 'Could not submit your review. Please try again.',
      };
    }

    return {
      ok: true,
      review: {
        id: generateId(),
        userId: null,
        rating: payload.rating,
        topic: payload.topic,
        title: payload.title,
        comment: payload.comment,
        displayName: payload.display_name,
        allowPublicTestimonial: payload.allow_public_testimonial,
        screenshotPath: null,
        appVersion: payload.app_version,
        platform: payload.platform,
        createdAt: new Date().toISOString(),
      },
    };
  } catch {
    return {
      ok: false,
      error: 'You appear to be offline. Reconnect and try submitting again.',
    };
  }
}

export async function fetchMyAppReviews(): Promise<AppReviewRecord[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  try {
    const sessionRes = await client.auth.getSession().catch(() => null);
    const userId = sessionRes?.data.session?.user?.id;
    if (!userId) return [];

    const { data, error } = await client
      .from('app_reviews')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(20);

    if (error || !Array.isArray(data)) return [];
    return (data as RawAppReviewRow[]).map(mapReviewRow);
  } catch {
    return [];
  }
}

export async function deleteMyAppReview(reviewId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  try {
    const { error } = await client.from('app_reviews').delete().eq('id', reviewId);
    return !error;
  } catch {
    return false;
  }
}
