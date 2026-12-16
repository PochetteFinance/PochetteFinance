import type {
  AccountCardColor,
  AccountCardIssuer,
  AccountCardPattern,
  AccountCardStyle,
} from '@/types/domain';

export type WalletChipTone = 'gold' | 'silver' | 'dark';
export const WALLET_CARD_ASPECT_RATIO = 1.6;

export interface WalletCardPalette {
  label: string;
  bg: readonly [string, string, string];
  text: string;
  muted: string;
  border: string;
  accent: string;
  isLight: boolean;
  chipTone: WalletChipTone;
  defaultPattern: AccountCardPattern;
}

export const WALLET_CARD_PALETTES: Record<AccountCardColor, WalletCardPalette> = {
  obsidian: {
    label: 'Obsidian',
    bg: ['#222228', '#121216', '#070709'] as const,
    text: '#FAFAFA',
    muted: 'rgba(250,250,250,0.64)',
    border: 'rgba(255,255,255,0.13)',
    accent: '#D4D4D8',
    isLight: false,
    chipTone: 'gold',
    defaultPattern: 'guilloche',
  },
  graphite: {
    label: 'Graphite',
    bg: ['#3A3B42', '#26272C', '#18181C'] as const,
    text: '#FAFAFA',
    muted: 'rgba(250,250,250,0.68)',
    border: 'rgba(255,255,255,0.16)',
    accent: '#E4E4E7',
    isLight: false,
    chipTone: 'silver',
    defaultPattern: 'monolith',
  },
  titanium: {
    label: 'Titanium',
    bg: ['#6E7785', '#49505C', '#262B33'] as const,
    text: '#F8FAFC',
    muted: 'rgba(248,250,252,0.70)',
    border: 'rgba(226,232,240,0.24)',
    accent: '#CBD5E1',
    isLight: false,
    chipTone: 'silver',
    defaultPattern: 'carbon',
  },
  porcelain: {
    label: 'Porcelain',
    bg: ['#FFFFFF', '#F7F8FA', '#EBEEF2'] as const,
    text: '#09090B',
    muted: 'rgba(9,9,11,0.58)',
    border: 'rgba(9,9,11,0.11)',
    accent: '#52525B',
    isLight: true,
    chipTone: 'dark',
    defaultPattern: 'grid',
  },
  silver: {
    label: 'Platinum',
    bg: ['#ECEFF3', '#D5DBE3', '#BCC4D0'] as const,
    text: '#0F172A',
    muted: 'rgba(15,23,42,0.62)',
    border: 'rgba(15,23,42,0.14)',
    accent: '#334155',
    isLight: true,
    chipTone: 'silver',
    defaultPattern: 'monolith',
  },
  champagne: {
    label: 'Champagne',
    bg: ['#F5EBD6', '#E5D3AF', '#CFB686'] as const,
    text: '#1F1608',
    muted: 'rgba(31,22,8,0.62)',
    border: 'rgba(120,86,32,0.22)',
    accent: '#7A5922',
    isLight: true,
    chipTone: 'gold',
    defaultPattern: 'emblem',
  },
  rosegold: {
    label: 'Rose Gold',
    bg: ['#EED0C2', '#D8AC9A', '#BA8874'] as const,
    text: '#23120D',
    muted: 'rgba(35,18,13,0.64)',
    border: 'rgba(124,66,48,0.24)',
    accent: '#7C4230',
    isLight: true,
    chipTone: 'gold',
    defaultPattern: 'nebula',
  },
  navy: {
    label: 'Midnight',
    bg: ['#1A2E5A', '#0F1C3A', '#070E1F'] as const,
    text: '#F3F7FF',
    muted: 'rgba(243,247,255,0.68)',
    border: 'rgba(147,197,253,0.22)',
    accent: '#93C5FD',
    isLight: false,
    chipTone: 'gold',
    defaultPattern: 'lattice',
  },
  sapphire: {
    label: 'Sapphire',
    bg: ['#1D6FA5', '#11476E', '#08233A'] as const,
    text: '#F0F9FF',
    muted: 'rgba(240,249,255,0.70)',
    border: 'rgba(125,211,252,0.28)',
    accent: '#7DD3FC',
    isLight: false,
    chipTone: 'silver',
    defaultPattern: 'orbit',
  },
  forest: {
    label: 'Forest',
    bg: ['#1B4D3E', '#103228', '#071914'] as const,
    text: '#F0FDF4',
    muted: 'rgba(240,253,244,0.68)',
    border: 'rgba(134,239,172,0.24)',
    accent: '#86EFAC',
    isLight: false,
    chipTone: 'gold',
    defaultPattern: 'chevron',
  },
  sage: {
    label: 'Sage',
    bg: ['#4E6E62', '#314940', '#192722'] as const,
    text: '#F2FBF7',
    muted: 'rgba(242,251,247,0.70)',
    border: 'rgba(167,243,208,0.24)',
    accent: '#A7F3D0',
    isLight: false,
    chipTone: 'silver',
    defaultPattern: 'strata',
  },
  jade: {
    label: 'Jade',
    bg: ['#198165', '#0F5240', '#07241B'] as const,
    text: '#F2FBF7',
    muted: 'rgba(242,251,247,0.70)',
    border: 'rgba(52,199,150,0.30)',
    accent: '#5EEAD4',
    isLight: false,
    chipTone: 'gold',
    defaultPattern: 'mesh',
  },
  ocean: {
    label: 'Ocean',
    bg: ['#0E7C86', '#0A4E59', '#05232A'] as const,
    text: '#F0FDFA',
    muted: 'rgba(240,253,250,0.68)',
    border: 'rgba(94,234,212,0.26)',
    accent: '#67E8F9',
    isLight: false,
    chipTone: 'silver',
    defaultPattern: 'contour',
  },
  slate: {
    label: 'Slate',
    bg: ['#395D87', '#1E3452', '#0D1726'] as const,
    text: '#F5F8FC',
    muted: 'rgba(245,248,252,0.68)',
    border: 'rgba(147,197,253,0.24)',
    accent: '#93C5FD',
    isLight: false,
    chipTone: 'silver',
    defaultPattern: 'contour',
  },
  royal: {
    label: 'Royal',
    bg: ['#2554C7', '#173485', '#0A1740'] as const,
    text: '#F5F8FF',
    muted: 'rgba(245,248,255,0.70)',
    border: 'rgba(147,197,253,0.30)',
    accent: '#60A5FA',
    isLight: false,
    chipTone: 'silver',
    defaultPattern: 'geometric',
  },
  amethyst: {
    label: 'Amethyst',
    bg: ['#6932C7', '#3F1B82', '#1B0A3B'] as const,
    text: '#FAF5FF',
    muted: 'rgba(250,245,255,0.70)',
    border: 'rgba(196,181,253,0.28)',
    accent: '#C4B5FD',
    isLight: false,
    chipTone: 'silver',
    defaultPattern: 'mesh',
  },
  crimson: {
    label: 'Crimson',
    bg: ['#9B1C3D', '#611027', '#2B0611'] as const,
    text: '#FFF5F7',
    muted: 'rgba(255,245,247,0.70)',
    border: 'rgba(253,164,175,0.26)',
    accent: '#FDA4AF',
    isLight: false,
    chipTone: 'gold',
    defaultPattern: 'ribbon',
  },
  cerise: {
    label: 'Cerise',
    bg: ['#D20C3E', '#A90A39', '#690A32'] as const,
    text: '#FFFFFF',
    muted: 'rgba(255,255,255,0.86)',
    border: 'rgba(255,225,236,0.28)',
    accent: '#FFB4C9',
    isLight: false,
    chipTone: 'silver',
    defaultPattern: 'ribbon',
  },
  rose: {
    label: 'Rose',
    bg: ['#A6546C', '#6D3044', '#33121E'] as const,
    text: '#FFF6F8',
    muted: 'rgba(255,246,248,0.70)',
    border: 'rgba(251,207,232,0.28)',
    accent: '#F9A8D4',
    isLight: false,
    chipTone: 'gold',
    defaultPattern: 'geometric',
  },
  bronze: {
    label: 'Bronze',
    bg: ['#925B38', '#58341E', '#24140B'] as const,
    text: '#FCF8F2',
    muted: 'rgba(252,248,242,0.68)',
    border: 'rgba(212,161,94,0.28)',
    accent: '#F3C68F',
    isLight: false,
    chipTone: 'gold',
    defaultPattern: 'emblem',
  },
  sunset: {
    label: 'Copper',
    bg: ['#C85322', '#7E2E10', '#361105'] as const,
    text: '#FFF7F2',
    muted: 'rgba(255,247,242,0.70)',
    border: 'rgba(253,186,116,0.28)',
    accent: '#FDBA74',
    isLight: false,
    chipTone: 'gold',
    defaultPattern: 'ribbon',
  },
  plum: {
    label: 'Plum',
    bg: ['#5C224A', '#3B1330', '#1C0717'] as const,
    text: '#FDF4FF',
    muted: 'rgba(253,244,255,0.68)',
    border: 'rgba(240,171,252,0.24)',
    accent: '#F0ABFC',
    isLight: false,
    chipTone: 'gold',
    defaultPattern: 'nebula',
  },
  indigo: {
    label: 'Indigo',
    bg: ['#3730A3', '#231D6E', '#110D3B'] as const,
    text: '#EEF2FF',
    muted: 'rgba(238,242,255,0.70)',
    border: 'rgba(165,180,252,0.28)',
    accent: '#A5B4FC',
    isLight: false,
    chipTone: 'silver',
    defaultPattern: 'vertex',
  },
  amber: {
    label: 'Amber',
    bg: ['#B4741E', '#74460E', '#331D04'] as const,
    text: '#FFFBEB',
    muted: 'rgba(255,251,235,0.70)',
    border: 'rgba(252,211,77,0.28)',
    accent: '#FCD34D',
    isLight: false,
    chipTone: 'gold',
    defaultPattern: 'origami',
  },
} as const;

export const WALLET_CARD_COLORS: readonly { color: AccountCardColor; label: string }[] = (
  Object.keys(WALLET_CARD_PALETTES) as AccountCardColor[]
).map((color) => ({ color, label: WALLET_CARD_PALETTES[color].label }));

export const WALLET_CARD_PATTERNS: readonly { pattern: AccountCardPattern; label: string }[] = [
  { pattern: 'guilloche', label: 'Guilloché' },
  { pattern: 'contour', label: 'Contour' },
  { pattern: 'geometric', label: 'Prism' },
  { pattern: 'mesh', label: 'Aurora' },
  { pattern: 'monolith', label: 'Brushed' },
  { pattern: 'grid', label: 'Ledger' },
  { pattern: 'ribbon', label: 'Silk' },
  { pattern: 'emblem', label: 'Compass' },
  { pattern: 'circuit', label: 'Circuit' },
  { pattern: 'orbit', label: 'Orbit' },
  { pattern: 'strata', label: 'Strata' },
  { pattern: 'vertex', label: 'Vertex' },
  { pattern: 'carbon', label: 'Carbon' },
  { pattern: 'ripple', label: 'Ripple' },
  { pattern: 'chevron', label: 'Chevron' },
  { pattern: 'nebula', label: 'Nebula' },
  { pattern: 'lattice', label: 'Lattice' },
  { pattern: 'origami', label: 'Origami' },
  { pattern: 'meridian', label: 'Meridian' },
  { pattern: 'helix', label: 'Helix' },
] as const;

export const WALLET_CARD_ISSUERS = {
  whish: { label: 'Whish Money', color: 'cerise', pattern: 'ribbon' },
  omt: { label: 'OMT', color: 'obsidian', pattern: 'contour' },
  'bank-audi': { label: 'Bank Audi', color: 'royal', pattern: 'monolith' },
  blom: { label: 'BLOM Bank', color: 'slate', pattern: 'geometric' },
  byblos: { label: 'Byblos Bank', color: 'amethyst', pattern: 'emblem' },
} as const satisfies Record<AccountCardIssuer, {
  label: string;
  color: AccountCardColor;
  pattern: AccountCardPattern;
}>;

const VALID_CARD_PATTERNS = new Set<AccountCardPattern>(
  WALLET_CARD_PATTERNS.map((item) => item.pattern),
);

export function parseWalletCardStyle(style?: string | null): {
  color: AccountCardColor;
  pattern: AccountCardPattern;
  palette: WalletCardPalette;
  issuer: AccountCardIssuer | null;
} {
  const raw = typeof style === 'string' ? style.trim() : '';
  const [rawColor, rawPattern, rawIssuer] = raw.split(':');
  const color: AccountCardColor =
    rawColor && Object.prototype.hasOwnProperty.call(WALLET_CARD_PALETTES, rawColor)
      ? (rawColor as AccountCardColor)
      : 'obsidian';
  const palette = WALLET_CARD_PALETTES[color];
  const pattern: AccountCardPattern =
    rawPattern && VALID_CARD_PATTERNS.has(rawPattern as AccountCardPattern)
      ? (rawPattern as AccountCardPattern)
      : palette.defaultPattern;
  const issuer = rawIssuer && Object.prototype.hasOwnProperty.call(WALLET_CARD_ISSUERS, rawIssuer)
    ? rawIssuer as AccountCardIssuer
    : null;
  return { color, pattern, palette, issuer };
}

export function formatWalletCardStyle(
  color: AccountCardColor,
  pattern?: AccountCardPattern,
  issuer?: AccountCardIssuer | null,
): AccountCardStyle {
  const palette = WALLET_CARD_PALETTES[color] ?? WALLET_CARD_PALETTES.obsidian;
  // Keep the color and pattern in their original positions for older clients.
  if (issuer) return `${color}:${pattern ?? palette.defaultPattern}:${issuer}`;
  if (!pattern || pattern === palette.defaultPattern) {
    return color;
  }
  return `${color}:${pattern}`;
}

export function selectWalletCardIssuer(style: AccountCardStyle, issuer: AccountCardIssuer | null): AccountCardStyle {
  const current = parseWalletCardStyle(style);
  if (!issuer) return current.issuer ? formatWalletCardStyle(current.color, current.pattern) : style;
  const preset = WALLET_CARD_ISSUERS[issuer];
  return formatWalletCardStyle(preset.color, preset.pattern, issuer);
}

export function isWalletIssuerPreset({ color, pattern, issuer }: ReturnType<typeof parseWalletCardStyle>): boolean {
  return !!issuer && color === WALLET_CARD_ISSUERS[issuer].color && pattern === WALLET_CARD_ISSUERS[issuer].pattern;
}
