export const SIGNUP_CONFIRMATION_PATH = 'auth/confirmed';
export const NATIVE_SIGNUP_CONFIRMATION_URL = 'pochette://' + SIGNUP_CONFIRMATION_PATH;

export function isSignupConfirmationUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'pochette:') {
      return [parsed.hostname, parsed.pathname.replace(/^\//, '')].filter(Boolean).join('/') === SIGNUP_CONFIRMATION_PATH;
    }
    if (parsed.protocol === 'exp:' || parsed.protocol === 'exps:') {
      const normalizedExpPath = parsed.pathname.replace(/^\/--(?=\/)/, '');
      return normalizedExpPath === '/' + SIGNUP_CONFIRMATION_PATH;
    }
    const normalizedPath = parsed.pathname.replace(/^\/app(?=\/)/, '').replace(/\/$/, '');
    return ['https:', 'http:'].includes(parsed.protocol) && normalizedPath === '/' + SIGNUP_CONFIRMATION_PATH;
  } catch {
    return false;
  }
}

export type SignupConfirmation =
  | { kind: 'otp'; type: 'signup' | 'email'; tokenHash: string }
  | { kind: 'code'; code: string }
  | { kind: 'session'; accessToken: string; refreshToken: string };

export function parseSignupConfirmation(url: string): SignupConfirmation | undefined {
  if (!isSignupConfirmationUrl(url)) return;
  const parsed = new URL(url);
  const params = new URLSearchParams(parsed.search);
  new URLSearchParams(parsed.hash.slice(1)).forEach((value, key) => params.set(key, value));
  const type = params.get('type');
  if (params.has('error') || params.has('error_code') || (type && type !== 'signup' && type !== 'email')) return;
  const tokenHash = params.get('token_hash');
  if (tokenHash && (type === 'signup' || type === 'email')) return { kind: 'otp', type, tokenHash };
  const code = params.get('code');
  if (code) return { kind: 'code', code };
  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');
  if ((type === 'signup' || type === 'email') && accessToken && refreshToken) {
    return { kind: 'session', accessToken, refreshToken };
  }
  return undefined;
}
