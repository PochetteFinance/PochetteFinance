import { describe, expect, it, test } from '@jest/globals';
import {
  WALLET_CARD_ISSUERS,
  WALLET_CARD_COLORS,
  WALLET_CARD_PALETTES,
  WALLET_CARD_PATTERNS,
  formatWalletCardStyle,
  isWalletIssuerPreset,
  parseWalletCardStyle,
  selectWalletCardIssuer,
} from '@/theme/cardStyles';
import type { AccountCardIssuer } from '@/types/domain';

describe('wallet card styles', () => {
  it('exposes all 24 palettes and 20 card design patterns', () => {
    expect(WALLET_CARD_COLORS).toHaveLength(24);
    expect(WALLET_CARD_PATTERNS).toHaveLength(20);

    const patternSet = new Set(WALLET_CARD_PATTERNS.map((p) => p.pattern));
    for (const { color } of WALLET_CARD_COLORS) {
      const palette = WALLET_CARD_PALETTES[color];
      expect(palette.bg).toHaveLength(3);
      expect(patternSet.has(palette.defaultPattern)).toBe(true);
    }
  });

  it('supports all 12 new geometric/surface card designs and new palettes', () => {
    const newPatterns = [
      'circuit',
      'orbit',
      'strata',
      'vertex',
      'carbon',
      'ripple',
      'chevron',
      'nebula',
      'lattice',
      'origami',
      'meridian',
      'helix',
    ] as const;

    for (const pattern of newPatterns) {
      const formatted = formatWalletCardStyle('obsidian', pattern);
      expect(formatted).toBe(`obsidian:${pattern}`);
      expect(parseWalletCardStyle(formatted)).toMatchObject({
        color: 'obsidian',
        pattern,
        issuer: null,
      });
    }

    const newColors = [
      'titanium',
      'rosegold',
      'navy',
      'sapphire',
      'forest',
      'sage',
      'plum',
      'indigo',
      'amber',
    ] as const;

    for (const color of newColors) {
      const parsed = parseWalletCardStyle(color);
      expect(parsed.color).toBe(color);
      expect(parsed.palette).toBe(WALLET_CARD_PALETTES[color]);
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

test('preserves styles saved before issuer presets and falls back for unknown values', () => {
  expect(parseWalletCardStyle('royal')).toMatchObject({ color: 'royal', pattern: 'geometric', issuer: null });
  expect(parseWalletCardStyle('ocean:grid')).toMatchObject({ color: 'ocean', pattern: 'grid', issuer: null });
  expect(parseWalletCardStyle('ocean:grid:unknown')).toMatchObject({ color: 'ocean', pattern: 'grid', issuer: null });
  expect(parseWalletCardStyle('constructor:unknown:constructor')).toMatchObject({
    color: 'obsidian', pattern: 'guilloche', issuer: null,
  });
});

test.each(Object.keys(WALLET_CARD_ISSUERS) as AccountCardIssuer[])('applies and restores the %s preset', issuer => {
  const preset = WALLET_CARD_ISSUERS[issuer];
  const saved = selectWalletCardIssuer('porcelain', issuer);
  expect(parseWalletCardStyle(saved)).toMatchObject({ color: preset.color, pattern: preset.pattern, issuer });
  expect(isWalletIssuerPreset(parseWalletCardStyle(saved))).toBe(true);
  expect(saved.split(':').slice(0, 2)).toEqual([preset.color, preset.pattern]);
});

test('can customize and clear an issuer without losing the current finish', () => {
  const custom = formatWalletCardStyle('champagne', 'ribbon', 'omt');
  expect(isWalletIssuerPreset(parseWalletCardStyle(custom))).toBe(false);
  expect(isWalletIssuerPreset(parseWalletCardStyle(selectWalletCardIssuer(custom, 'omt')))).toBe(true);
  expect(parseWalletCardStyle(custom)).toMatchObject({ color: 'champagne', pattern: 'ribbon', issuer: 'omt' });
  expect(selectWalletCardIssuer(custom, null)).toBe('champagne:ribbon');
});
