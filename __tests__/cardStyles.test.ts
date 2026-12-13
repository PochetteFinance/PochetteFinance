import { describe, expect, it } from '@jest/globals';
import {
  WALLET_CARD_COLORS,
  WALLET_CARD_PALETTES,
  WALLET_CARD_PATTERNS,
  formatWalletCardStyle,
  parseWalletCardStyle,
} from '@/theme/cardStyles';

describe('wallet card styles', () => {
  it('exposes all 14 professional palettes and 8 card design patterns', () => {
    expect(WALLET_CARD_COLORS).toHaveLength(14);
    expect(WALLET_CARD_PATTERNS).toHaveLength(8);

    const patternSet = new Set(WALLET_CARD_PATTERNS.map((p) => p.pattern));
    for (const { color } of WALLET_CARD_COLORS) {
      const palette = WALLET_CARD_PALETTES[color];
      expect(palette.bg).toHaveLength(3);
      expect(patternSet.has(palette.defaultPattern)).toBe(true);
    }
  });

  it('parses bare legacy card styles using each palette default pattern', () => {
    const obsidian = parseWalletCardStyle('obsidian');
    expect(obsidian.color).toBe('obsidian');
    expect(obsidian.pattern).toBe(WALLET_CARD_PALETTES.obsidian.defaultPattern);

    const porcelain = parseWalletCardStyle('porcelain');
    expect(porcelain.color).toBe('porcelain');
    expect(porcelain.palette.isLight).toBe(true);
    expect(porcelain.pattern).toBe(WALLET_CARD_PALETTES.porcelain.defaultPattern);
  });

  it('parses and formats composite color:pattern styles cleanly', () => {
    const formatted = formatWalletCardStyle('royal', 'emblem');
    expect(formatted).toBe('royal:emblem');

    const parsed = parseWalletCardStyle(formatted);
    expect(parsed.color).toBe('royal');
    expect(parsed.pattern).toBe('emblem');
    expect(parsed.palette).toBe(WALLET_CARD_PALETTES.royal);

    // Default pattern collapses to bare color for compact storage
    const defaultFormatted = formatWalletCardStyle('royal', WALLET_CARD_PALETTES.royal.defaultPattern);
    expect(defaultFormatted).toBe('royal');
  });

  it('falls back safely on unknown colors or patterns', () => {
    const unknownAll = parseWalletCardStyle('nonexistent:weird');
    expect(unknownAll.color).toBe('obsidian');
    expect(unknownAll.pattern).toBe(WALLET_CARD_PALETTES.obsidian.defaultPattern);

    const unknownPattern = parseWalletCardStyle('crimson:unknown');
    expect(unknownPattern.color).toBe('crimson');
    expect(unknownPattern.pattern).toBe(WALLET_CARD_PALETTES.crimson.defaultPattern);

    const empty = parseWalletCardStyle(undefined);
    expect(empty.color).toBe('obsidian');
  });
});
