export interface PasswordCheck {
  minLength: boolean;
  hasLower: boolean;
  hasUpper: boolean;
  hasNumber: boolean;
  hasSymbol: boolean;
}

export type PasswordStrengthLevel = 0 | 1 | 2 | 3 | 4;

export interface PasswordEvaluation {
  checks: PasswordCheck;
  meetsMinimum: boolean;
  level: PasswordStrengthLevel;
  label: '' | 'Weak' | 'Fair' | 'Good' | 'Strong';
}

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const MIN_PASSWORD_LENGTH = 8;

export function isValidEmail(email: string): boolean {
  return EMAIL_PATTERN.test(email.trim());
}

export function evaluatePassword(password: string): PasswordEvaluation {
  const checks: PasswordCheck = {
    minLength: password.length >= MIN_PASSWORD_LENGTH,
    hasLower: /[a-z]/.test(password),
    hasUpper: /[A-Z]/.test(password),
    hasNumber: /\d/.test(password),
    hasSymbol: /[^A-Za-z0-9]/.test(password),
  };

  if (!password) {
    return { checks, meetsMinimum: false, level: 0, label: '' };
  }

  const hasMixedCase = checks.hasLower && checks.hasUpper;
  const meetsMinimum = checks.minLength && hasMixedCase && checks.hasNumber;

  let score = 0;
  if (password.length >= 6) score += 1;
  if (checks.minLength) score += 1;
  if (hasMixedCase) score += 1;
  if (checks.hasNumber) score += 1;
  if (checks.hasSymbol || password.length >= 12) score += 1;

  if (!checks.minLength || score <= 2) {
    return { checks, meetsMinimum, level: 1, label: 'Weak' };
  }
  if (!meetsMinimum || score === 3) {
    return { checks, meetsMinimum, level: 2, label: 'Fair' };
  }
  if (score === 4) {
    return { checks, meetsMinimum, level: 3, label: 'Good' };
  }
  return { checks, meetsMinimum, level: 4, label: 'Strong' };
}
