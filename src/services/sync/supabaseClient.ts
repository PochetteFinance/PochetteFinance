import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { NATIVE_SIGNUP_CONFIRMATION_URL, isSignupConfirmationUrl, parseSignupConfirmation, SIGNUP_CONFIRMATION_PATH } from './authLinks';

declare const require: ((id: string) => unknown) | undefined;

export interface SupabaseAuthResult {
  ok: boolean;
  email?: string | null;
  needsEmailConfirmation?: boolean;
  canceled?: boolean;
  pendingRedirect?: boolean;
  error?: string;
}

export const OAUTH_CALLBACK_PATH = 'auth/callback';
export const NATIVE_OAUTH_CALLBACK_URL = 'pochette://' + OAUTH_CALLBACK_PATH;

export interface SupabaseUserInfo {
  id: string;
  email: string | null;
}

function getSupabaseEnv(): { url: string; anonKey: string } {
  const url = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').trim();
  const anonKey = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '').trim();
  return { url, anonKey };
}

export function getSupabaseEnvConfig(): { url: string; anonKey: string } {
  return getSupabaseEnv();
}

export function isSupabaseConfigured(): boolean {
  const { url, anonKey } = getSupabaseEnv();
  return /^https?:\/\/.+/.test(url) && anonKey.length > 10;
}

let cachedClient: SupabaseClient | null = null;
let cachedConfigKey = '';

function getPlatformOS(): string {
  if (typeof require === 'function') {
    try {
      const rn = require('react-native') as { Platform?: { OS?: string } };
      if (rn?.Platform?.OS) return rn.Platform.OS;
    } catch {
      // Fallback below
    }
  }
  return 'web';
}

function isReactNativeRuntime(): boolean {
  if (typeof navigator !== 'undefined' && navigator.product === 'ReactNative') return true;
  if (typeof require === 'function') {
    try {
      const rn = require('react-native') as { Platform?: { OS?: string } };
      return rn?.Platform?.OS === 'ios' || rn?.Platform?.OS === 'android';
    } catch {
      return false;
    }
  }
  return false;
}

function getAuthStorageAdapter():
  | {
      getItem: (key: string) => Promise<string | null>;
      setItem: (key: string, value: string) => Promise<void>;
      removeItem: (key: string) => Promise<void>;
    }
  | undefined {
  if (isReactNativeRuntime() && typeof require === 'function') {
    try {
      const mod = require('@react-native-async-storage/async-storage') as {
        default?: {
          getItem?: (k: string) => Promise<string | null>;
          setItem?: (k: string, v: string) => Promise<void>;
          removeItem?: (k: string) => Promise<void>;
        };
        getItem?: (k: string) => Promise<string | null>;
        setItem?: (k: string, v: string) => Promise<void>;
        removeItem?: (k: string) => Promise<void>;
      };
      const AsyncStorage = mod?.default ?? mod;
      if (
        typeof AsyncStorage?.getItem !== 'function' ||
        typeof AsyncStorage?.setItem !== 'function' ||
        typeof AsyncStorage?.removeItem !== 'function'
      ) {
        return undefined;
      }
      return {
        getItem: (k: string) => AsyncStorage.getItem!(k),
        setItem: (k: string, v: string) => AsyncStorage.setItem!(k, v),
        removeItem: (k: string) => AsyncStorage.removeItem!(k),
      };
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) {
    return null;
  }

  const { url, anonKey } = getSupabaseEnv();
  const key = `${url}::${anonKey}`;
  if (cachedClient && cachedConfigKey === key) {
    return cachedClient;
  }

  try {
    const storage = getAuthStorageAdapter();
    cachedClient = createClient(url, anonKey, {
      auth: {
        ...(storage ? { storage } : {}),
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });
    cachedConfigKey = key;
    return cachedClient;
  } catch {
    return null;
  }
}

export async function getSupabaseUser(): Promise<SupabaseUserInfo | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  try {
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) return null;
    return {
      id: data.user.id,
      email: data.user.email ?? null,
    };
  } catch {
    return null;
  }
}

export async function signInWithSupabase(
  email: string,
  password: string,
): Promise<SupabaseAuthResult> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      error: 'Cloud Sync is not configured. Add Supabase URL and anon key to enable sync.',
    };
  }

  try {
    const { data, error } = await client.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) {
      return {
        ok: false,
        error: error.message,
        needsEmailConfirmation: error.code === 'email_not_confirmed',
      };
    }
    return {
      ok: true,
      email: data.user?.email ?? email.trim(),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to sign in.',
    };
  }
}

async function isExpoGoRuntime(): Promise<boolean> {
  try {
    const mod = await import('expo-constants');
    const constants = mod.default as { executionEnvironment?: string } | undefined;
    return constants?.executionEnvironment === 'storeClient';
  } catch {
    return false;
  }
}

async function webAuthRedirect(path: string): Promise<string> {
  if (typeof window !== 'undefined' && window.location?.origin) {
    const baseUrl = (process.env.EXPO_BASE_URL || '').replace(/\/+$/, '');
    const prefix = baseUrl || (window.location.pathname === '/app' || window.location.pathname.startsWith('/app/') ? '/app' : '');
    return `${window.location.origin}${prefix}/${path}`;
  }
  const { createURL } = await import('expo-linking');
  return createURL('/' + path);
}

async function signupConfirmationRedirect() {
  const os = getPlatformOS();
  if (os === 'web') return webAuthRedirect(SIGNUP_CONFIRMATION_PATH);
  if (await isExpoGoRuntime()) {
    const { createURL } = await import('expo-linking');
    return createURL('/' + SIGNUP_CONFIRMATION_PATH);
  }
  return NATIVE_SIGNUP_CONFIRMATION_URL;
}

export async function signUpWithSupabase(
  email: string,
  password: string,
): Promise<SupabaseAuthResult> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      error: 'Cloud Sync is not configured. Add Supabase URL and anon key to enable sync.',
    };
  }

  try {
    const emailRedirectTo = await signupConfirmationRedirect();
    const { data, error } = await client.auth.signUp({
      email: email.trim(),
      password,
      options: { emailRedirectTo },
    });
    if (error) {
      const msg = /already\s+(registered|exists|in\s+use)|user_already_exists/i.test(error.message)
        ? 'An account with this email already exists. Please sign in instead.'
        : error.message;
      return { ok: false, error: msg };
    }
    // Supabase obfuscates duplicate sign-ups by returning a user with an empty identities array
    // and no session when email confirmation is enabled.
    if (Array.isArray(data.user?.identities) && data.user.identities.length === 0) {
      return {
        ok: false,
        error: 'An account with this email already exists. Please sign in instead.',
      };
    }
    return {
      ok: true,
      email: data.user?.email ?? email.trim(),
      needsEmailConfirmation: !data.session,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to create account.',
    };
  }
}

export const PASSWORD_RESET_PATH = 'reset-password';

export async function resendSignupConfirmation(email: string): Promise<SupabaseAuthResult> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: 'Email confirmation is unavailable on this build.' };

  try {
    const { error } = await client.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: { emailRedirectTo: await signupConfirmationRedirect() },
    });
    return error ? { ok: false, error: error.message } : { ok: true };
  } catch {
    return { ok: false, error: 'Could not request another confirmation email. Try again.' };
  }
}

export async function completeSignupConfirmation(url: string): Promise<boolean> {
  const confirmation = parseSignupConfirmation(url);
  const client = getSupabaseClient();
  if (!confirmation || !client) return false;
  try {
    const { data, error } = confirmation.kind === 'otp'
      ? await client.auth.verifyOtp({ type: confirmation.type, token_hash: confirmation.tokenHash })
      : confirmation.kind === 'code' ? await client.auth.exchangeCodeForSession(confirmation.code)
        : await client.auth.setSession({ access_token: confirmation.accessToken, refresh_token: confirmation.refreshToken });
    return !error && Boolean(data.session);
  } catch {
    return false;
  }
}

function authLinkParams(url: string): URLSearchParams {
  const parsed = new URL(url);
  const params = new URLSearchParams(parsed.search);
  new URLSearchParams(parsed.hash.slice(1)).forEach((value, key) => params.set(key, value));
  return params;
}

export function isPasswordRecoveryUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.pathname.replace(/^\/(?:app\/|--\/)?/, '').replace(/\/$/, '') === PASSWORD_RESET_PATH
      || (parsed.protocol === 'pochette:' && parsed.hostname === PASSWORD_RESET_PATH)
      || authLinkParams(url).get('type') === 'recovery';
  } catch {
    return false;
  }
}

export async function requestPasswordReset(email: string): Promise<SupabaseAuthResult> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: 'Password recovery is unavailable on this build.' };

  try {
    const os = getPlatformOS();
    const redirectTo = os === 'web' ? await webAuthRedirect(PASSWORD_RESET_PATH)
      : (await isExpoGoRuntime()) ? (await import('expo-linking')).createURL('/' + PASSWORD_RESET_PATH)
        : `pochette://${PASSWORD_RESET_PATH}`;
    const { error } = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo });
    return error ? { ok: false, error: error.message } : { ok: true };
  } catch {
    return { ok: false, error: 'Could not send the reset link. Try again.' };
  }
}

export async function openPasswordRecovery(url: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client || !isPasswordRecoveryUrl(url)) return false;

  try {
    const params = authLinkParams(url);
    if (params.has('error') || params.has('error_code')) return false;
    const code = params.get('code');
    const tokenHash = params.get('token_hash');
    if (params.get('type') === 'recovery' && tokenHash) {
      const { data, error } = await client.auth.verifyOtp({ type: 'recovery', token_hash: tokenHash });
      return !error && Boolean(data.session);
    }
    if (code) {
      const { data, error } = await client.auth.exchangeCodeForSession(code);
      return !error && Boolean(data.session);
    }
    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token');
    if (params.get('type') !== 'recovery' || !accessToken || !refreshToken) return false;
    const { data, error } = await client.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
    return !error && Boolean(data.session);
  } catch {
    return false;
  }
}

export async function updateRecoveredPassword(password: string): Promise<SupabaseAuthResult> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: 'Password recovery is unavailable on this build.' };

  try {
    const { error } = await client.auth.updateUser({ password });
    return error ? { ok: false, error: error.message } : { ok: true };
  } catch {
    return { ok: false, error: 'Could not update your password. Try again.' };
  }
}

const inFlightAuthUrls = new Map<string, Promise<boolean>>();
const completedAuthUrls = new Map<string, boolean>();

function extractAuthUrlKey(url: string): string | null {
  try {
    const hashIndex = url.indexOf('#');
    const queryIndex = url.indexOf('?');
    const queryString =
      queryIndex >= 0 ? url.slice(queryIndex + 1, hashIndex >= 0 ? hashIndex : undefined) : '';
    const hashString = hashIndex >= 0 ? url.slice(hashIndex + 1) : '';
    const queryParams = new URLSearchParams(queryString);
    const hashParams = new URLSearchParams(hashString);
    const code = queryParams.get('code') ?? hashParams.get('code');
    if (code) return `code:${code}`;
    const accessToken = hashParams.get('access_token') ?? queryParams.get('access_token');
    const refreshToken = hashParams.get('refresh_token') ?? queryParams.get('refresh_token');
    if (accessToken && refreshToken) return `token:${accessToken}`;
    return null;
  } catch {
    return null;
  }
}

export function hasPendingAuthUrlExchange(): boolean {
  return inFlightAuthUrls.size > 0;
}

export async function waitForPendingAuthUrlExchange(): Promise<void> {
  if (inFlightAuthUrls.size === 0) return;
  await Promise.allSettled(Array.from(inFlightAuthUrls.values()));
}

export async function handleSupabaseAuthUrl(url: string): Promise<boolean> {
  const client = getSupabaseClient();
  // The confirmation and recovery screens own their respective auth requests.
  if (!client || !url || isSignupConfirmationUrl(url) || isPasswordRecoveryUrl(url)) return false;

  const key = extractAuthUrlKey(url);
  if (!key) return false;

  const existing = inFlightAuthUrls.get(key);
  if (existing) return existing;
  if (completedAuthUrls.has(key)) return completedAuthUrls.get(key) ?? false;

  const promise = (async () => {
    try {
      const hashIndex = url.indexOf('#');
      const queryIndex = url.indexOf('?');
      const queryString =
        queryIndex >= 0 ? url.slice(queryIndex + 1, hashIndex >= 0 ? hashIndex : undefined) : '';
      const hashString = hashIndex >= 0 ? url.slice(hashIndex + 1) : '';

      const queryParams = new URLSearchParams(queryString);
      const hashParams = new URLSearchParams(hashString);

      const code = queryParams.get('code') ?? hashParams.get('code');
      if (code) {
        const { error } = await client.auth.exchangeCodeForSession(code);
        return !error;
      }

      const accessToken = hashParams.get('access_token') ?? queryParams.get('access_token');
      const refreshToken = hashParams.get('refresh_token') ?? queryParams.get('refresh_token');
      if (accessToken && refreshToken) {
        const { error } = await client.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        return !error;
      }

      return false;
    } catch {
      return false;
    }
  })();

  inFlightAuthUrls.set(key, promise);
  try {
    const ok = await promise;
    if (ok) {
      completedAuthUrls.set(key, true);
      if (completedAuthUrls.size > 20) {
        const firstKey = completedAuthUrls.keys().next().value;
        if (firstKey !== undefined) completedAuthUrls.delete(firstKey);
      }
    }
    return ok;
  } finally {
    inFlightAuthUrls.delete(key);
  }
}

function formatOAuthError(provider: 'google' | 'apple', rawMessage?: string | null): string {
  const label = provider === 'apple' ? 'Apple' : 'Google';
  const msg = (rawMessage ?? '').trim();
  if (!msg) return `Unable to sign in with ${label}. Please try again.`;
  if (/provider is not enabled|unsupported provider/i.test(msg)) {
    return `${label} sign-in is not enabled on the server yet.`;
  }
  if (/cancel/i.test(msg)) {
    return `${label} sign-in was canceled.`;
  }
  return msg;
}

async function oauthCallbackRedirect(): Promise<string> {
  const os = getPlatformOS();
  if (os === 'web') return webAuthRedirect(OAUTH_CALLBACK_PATH);
  if (await isExpoGoRuntime()) {
    const { createURL } = await import('expo-linking');
    return createURL('/' + OAUTH_CALLBACK_PATH);
  }
  return NATIVE_OAUTH_CALLBACK_URL;
}

export interface OAuthSignInOptions {
  onOAuthReturned?: () => void;
}

async function signInWithOAuthProvider(
  provider: 'google' | 'apple',
  options?: OAuthSignInOptions,
): Promise<SupabaseAuthResult> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      error: 'Cloud Sync is not configured. Add Supabase URL and anon key to enable sync.',
    };
  }

  try {
    const os = getPlatformOS();
    const redirectTo = await oauthCallbackRedirect();

    if (os === 'web') {
      const { error } = await client.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo,
          ...(provider === 'google' ? { queryParams: { prompt: 'select_account' } } : {}),
        },
      });
      if (error) {
        return { ok: false, error: formatOAuthError(provider, error.message) };
      }
      return { ok: true, pendingRedirect: true };
    }

    const { data, error } = await client.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo,
        skipBrowserRedirect: true,
        ...(provider === 'google' ? { queryParams: { prompt: 'select_account' } } : {}),
      },
    });
    if (error || !data?.url) {
      return { ok: false, error: formatOAuthError(provider, error?.message) };
    }

    const WebBrowser = await import('expo-web-browser');
    WebBrowser.maybeCompleteAuthSession();
    const res = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);

    if (res.type === 'cancel' || res.type === 'dismiss') {
      return { ok: false, canceled: true };
    }

    if (res.type !== 'success' || !res.url) {
      return { ok: false, error: formatOAuthError(provider) };
    }

    try {
      const params = authLinkParams(res.url);
      const errDesc = params.get('error_description') ?? params.get('error');
      if (errDesc) {
        return { ok: false, error: formatOAuthError(provider, errDesc) };
      }
    } catch {
      // Ignore URL parse error and let handleSupabaseAuthUrl inspect it.
    }

    options?.onOAuthReturned?.();

    const handled = await handleSupabaseAuthUrl(res.url);
    const user = await getSupabaseUser();
    if (!handled && !user) {
      return { ok: false, error: formatOAuthError(provider) };
    }

    return {
      ok: true,
      email: user?.email ?? null,
    };
  } catch (err) {
    return {
      ok: false,
      error: formatOAuthError(provider, err instanceof Error ? err.message : undefined),
    };
  }
}

export async function signInWithGoogle(options?: OAuthSignInOptions): Promise<SupabaseAuthResult> {
  return signInWithOAuthProvider('google', options);
}

export async function signInWithApple(options?: OAuthSignInOptions): Promise<SupabaseAuthResult> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      error: 'Cloud Sync is not configured. Add Supabase URL and anon key to enable sync.',
    };
  }

  try {
    const os = getPlatformOS();
    if (os === 'ios') {
      const AppleAuthentication = await import('expo-apple-authentication');
      const available = await AppleAuthentication.isAvailableAsync().catch(() => false);
      if (available) {
        const Crypto = await import('expo-crypto');
        const bytes = await Crypto.getRandomBytesAsync(16);
        const rawNonce = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
        const hashedNonce = await Crypto.digestStringAsync(
          Crypto.CryptoDigestAlgorithm.SHA256,
          rawNonce,
        );

        const credential = await AppleAuthentication.signInAsync({
          requestedScopes: [
            AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
            AppleAuthentication.AppleAuthenticationScope.EMAIL,
          ],
          nonce: hashedNonce,
        });

        if (!credential.identityToken) {
          return { ok: false, error: 'Apple did not return an identity token. Please try again.' };
        }

        const { data, error } = await client.auth.signInWithIdToken({
          provider: 'apple',
          token: credential.identityToken,
          nonce: rawNonce,
        });

        if (error) {
          return { ok: false, error: formatOAuthError('apple', error.message) };
        }

        // Apple only sends the user's name on their very first authorization.
        const fullName = [credential.fullName?.givenName, credential.fullName?.familyName]
          .filter(Boolean)
          .join(' ')
          .trim();
        if (fullName) {
          void client.auth.updateUser({ data: { full_name: fullName } }).catch(() => {});
        }

        return {
          ok: true,
          email: data.user?.email ?? credential.email ?? null,
        };
      }
    }

    return await signInWithOAuthProvider('apple', options);
  } catch (err) {
    const code = (err as { code?: string } | null)?.code;
    if (code === 'ERR_REQUEST_CANCELED') {
      return { ok: false, canceled: true };
    }
    return {
      ok: false,
      error: formatOAuthError('apple', err instanceof Error ? err.message : undefined),
    };
  }
}

export async function signOutSupabase(): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: true };
  }
  try {
    const { error } = await client.auth.signOut();
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to sign out.',
    };
  }
}
