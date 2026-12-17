import { expect, test } from '@jest/globals';
import { isSignupConfirmationUrl, NATIVE_SIGNUP_CONFIRMATION_URL, parseSignupConfirmation } from '@/services/sync/authLinks';

test('recognizes confirmation deep links and supports session fragments, codes, and token hashes', () => {
  expect(NATIVE_SIGNUP_CONFIRMATION_URL).toBe('pochette://auth/confirmed');
  expect(parseSignupConfirmation(NATIVE_SIGNUP_CONFIRMATION_URL + '#access_token=a&refresh_token=r&type=signup'))
    .toEqual({ kind: 'session', accessToken: 'a', refreshToken: 'r' });
  expect(parseSignupConfirmation('pochette:///auth/confirmed?code=code')).toEqual({ kind: 'code', code: 'code' });
  expect(parseSignupConfirmation('https://example.com/auth/confirmed?type=email&token_hash=hash'))
    .toEqual({ kind: 'otp', type: 'email', tokenHash: 'hash' });
  expect(parseSignupConfirmation('https://example.com/app/auth/confirmed?type=email&token_hash=hash'))
    .toEqual({ kind: 'otp', type: 'email', tokenHash: 'hash' });
});

test('keeps recovery and invalid confirmation links out of the signup exchange', () => {
  expect(isSignupConfirmationUrl('pochette://reset-password?code=code')).toBe(false);
  expect(parseSignupConfirmation(NATIVE_SIGNUP_CONFIRMATION_URL + '?type=recovery&code=code')).toBeUndefined();
  expect(parseSignupConfirmation(NATIVE_SIGNUP_CONFIRMATION_URL + '?error_code=otp_expired&code=code')).toBeUndefined();
  expect(parseSignupConfirmation(NATIVE_SIGNUP_CONFIRMATION_URL + '#access_token=a')).toBeUndefined();
});
