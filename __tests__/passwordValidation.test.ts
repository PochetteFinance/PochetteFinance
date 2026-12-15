import { describe, expect, it } from '@jest/globals';
import {
  evaluatePassword,
  isValidEmail,
  MIN_PASSWORD_LENGTH,
} from '@/utils/passwordValidation';

describe('passwordValidation', () => {
  it('validates email format cleanly', () => {
    expect(isValidEmail('alex@pochette.app')).toBe(true);
    expect(isValidEmail('  alex.smith+1@gmail.com  ')).toBe(true);
    expect(isValidEmail('')).toBe(false);
    expect(isValidEmail('not-an-email')).toBe(false);
    expect(isValidEmail('alex@localhost')).toBe(false);
    expect(isValidEmail('alex @gmail.com')).toBe(false);
  });

  it('rejects passwords shorter than minimum length or missing required character classes', () => {
    expect(MIN_PASSWORD_LENGTH).toBe(8);
    expect(evaluatePassword('').meetsMinimum).toBe(false);
    expect(evaluatePassword('Ab1').meetsMinimum).toBe(false);
    expect(evaluatePassword('Abcdef1').meetsMinimum).toBe(false); // 7 chars
    expect(evaluatePassword('abcdefgh1').meetsMinimum).toBe(false); // no uppercase
    expect(evaluatePassword('ABCDEFGH1').meetsMinimum).toBe(false); // no lowercase
    expect(evaluatePassword('Abcdefgh').meetsMinimum).toBe(false); // no number
  });

  it('accepts strong passwords and grades strength levels accurately', () => {
    const good = evaluatePassword('Pochette1');
    expect(good.meetsMinimum).toBe(true);
    expect(good.level).toBe(3);
    expect(good.label).toBe('Good');

    const strongSymbol = evaluatePassword('Pochette1!');
    expect(strongSymbol.meetsMinimum).toBe(true);
    expect(strongSymbol.level).toBe(4);
    expect(strongSymbol.label).toBe('Strong');

    const strongLong = evaluatePassword('PochetteVault2026');
    expect(strongLong.meetsMinimum).toBe(true);
    expect(strongLong.level).toBe(4);
    expect(strongLong.label).toBe('Strong');
  });
});
