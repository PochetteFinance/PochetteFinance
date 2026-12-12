import { Platform, type TextStyle, type ViewStyle } from 'react-native';
import type { AccentPreset } from '@/types/domain';

export interface AccentPalette {
  light: string;
  dark: string;
  lightSoft: string;
  darkSoft: string;
  lightOnAccent: string;
  darkOnAccent: string;
  label: string;
}

export const ACCENT_PRESETS: Record<AccentPreset, AccentPalette> = {
  jade: {
    light: '#1F8A65',
    dark: '#34C796',
    lightSoft: 'rgba(31, 138, 101, 0.10)',
    darkSoft: 'rgba(52, 199, 150, 0.14)',
    lightOnAccent: '#FFFFFF',
    darkOnAccent: '#041A12',
    label: 'Jade',
  },
  slate: {
    light: '#2E6BC6',
    dark: '#5E9EFF',
    lightSoft: 'rgba(46, 107, 198, 0.10)',
    darkSoft: 'rgba(94, 158, 255, 0.14)',
    lightOnAccent: '#FFFFFF',
    darkOnAccent: '#071426',
    label: 'Slate',
  },
  bronze: {
    light: '#9E6E33',
    dark: '#D4A15E',
    lightSoft: 'rgba(158, 110, 51, 0.11)',
    darkSoft: 'rgba(212, 161, 94, 0.14)',
    lightOnAccent: '#FFFFFF',
    darkOnAccent: '#1D1306',
    label: 'Bronze',
  },
  graphite: {
    light: '#18181B',
    dark: '#F4F4F5',
    lightSoft: 'rgba(24, 24, 27, 0.08)',
    darkSoft: 'rgba(244, 244, 245, 0.12)',
    lightOnAccent: '#FFFFFF',
    darkOnAccent: '#09090B',
    label: 'Graphite',
  },
};

export interface ThemeColors {
  isDark: boolean;
  // Surfaces
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceSubtle: string;
  surfacePressed: string;
  dockBackground: string;
  dockBorder: string;
  // Borders
  border: string;
  borderStrong: string;
  hairline: string;
  // Typography
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  textInverse: string;
  // Accent
  accent: string;
  accentSoft: string;
  onAccent: string;
  // Semantics
  income: string;
  incomeSoft: string;
  expense: string;
  expenseSoft: string;
  warning: string;
  warningSoft: string;
  transfer: string;
  transferSoft: string;
  // Charts (monochromatic first + restrained category differentiation)
  chartPrimary: string;
  chartSecondary: string;
  chartMuted: string;
  chartGrid: string;
  chartSeries: readonly string[];
  // Overlays
  scrim: string;
}

export function buildThemeColors(isDark: boolean, preset: AccentPreset): ThemeColors {
  const accentDef = ACCENT_PRESETS[preset] ?? ACCENT_PRESETS.jade;
  const accent = isDark ? accentDef.dark : accentDef.light;
  const accentSoft = isDark ? accentDef.darkSoft : accentDef.lightSoft;
  const onAccent = isDark ? accentDef.darkOnAccent : accentDef.lightOnAccent;

  if (isDark) {
    return {
      isDark: true,
      background: '#000000',
      surface: '#0E0E10',
      surfaceElevated: '#17171A',
      surfaceSubtle: '#121215',
      surfacePressed: '#222227',
      dockBackground: 'rgba(18, 18, 21, 0.88)',
      dockBorder: 'rgba(255, 255, 255, 0.10)',
      border: 'rgba(255, 255, 255, 0.08)',
      borderStrong: 'rgba(255, 255, 255, 0.15)',
      hairline: 'rgba(255, 255, 255, 0.06)',
      textPrimary: '#FAFAFA',
      textSecondary: '#A1A1AA',
      textTertiary: '#71717A',
      textInverse: '#09090B',
      accent,
      accentSoft,
      onAccent,
      income: '#34C796',
      incomeSoft: 'rgba(52, 199, 150, 0.13)',
      expense: '#F06464',
      expenseSoft: 'rgba(240, 100, 100, 0.13)',
      warning: '#E8AD38',
      warningSoft: 'rgba(232, 173, 56, 0.14)',
      transfer: '#7D89E8',
      transferSoft: 'rgba(125, 137, 232, 0.14)',
      chartPrimary: accent,
      chartSecondary: '#D4D4D8',
      chartMuted: '#3F3F46',
      chartGrid: 'rgba(255, 255, 255, 0.07)',
      chartSeries: [
        accent,
        '#E4E4E7',
        '#A1A1AA',
        '#64A8D1',
        '#C79E68',
        '#8F88D8',
        '#6E7278',
      ],
      scrim: 'rgba(0, 0, 0, 0.72)',
    };
  }

  return {
    isDark: false,
    background: '#F6F6F8',
    surface: '#FFFFFF',
    surfaceElevated: '#FFFFFF',
    surfaceSubtle: '#EFEFF2',
    surfacePressed: '#E6E6EB',
    dockBackground: 'rgba(255, 255, 255, 0.90)',
    dockBorder: 'rgba(9, 9, 11, 0.08)',
    border: 'rgba(9, 9, 11, 0.07)',
    borderStrong: 'rgba(9, 9, 11, 0.14)',
    hairline: 'rgba(9, 9, 11, 0.055)',
    textPrimary: '#09090B',
    textSecondary: '#52525B',
    textTertiary: '#8E8E93',
    textInverse: '#FAFAFA',
    accent,
    accentSoft,
    onAccent,
    income: '#1F8A65',
    incomeSoft: 'rgba(31, 138, 101, 0.10)',
    expense: '#CE3B3B',
    expenseSoft: 'rgba(206, 59, 59, 0.10)',
    warning: '#B97A10',
    warningSoft: 'rgba(185, 122, 16, 0.11)',
    transfer: '#4F5BD5',
    transferSoft: 'rgba(79, 91, 213, 0.10)',
    chartPrimary: accent,
    chartSecondary: '#27272A',
    chartMuted: '#D4D4D8',
    chartGrid: 'rgba(9, 9, 11, 0.06)',
    chartSeries: [
      accent,
      '#18181B',
      '#71717A',
      '#3B78A8',
      '#A67B43',
      '#6861B5',
      '#A1A1AA',
    ],
    scrim: 'rgba(9, 9, 11, 0.44)',
  };
}

export const SPACING = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  xxxl: 40,
} as const;

export const RADII = {
  xs: 8,
  sm: 12,
  md: 16,
  lg: 22,
  xl: 28,
  pill: 999,
} as const;

export const ICON_SIZES = {
  xs: 14,
  sm: 18,
  md: 20,
  lg: 24,
  xl: 28,
} as const;

export const TABULAR_NUMS: TextStyle = {
  fontVariant: ['tabular-nums'],
};

export const TYPOGRAPHY: Record<string, TextStyle> = {
  heroBalance: {
    fontSize: 40,
    lineHeight: 46,
    fontWeight: '700',
    letterSpacing: -1.4,
    fontVariant: ['tabular-nums'],
  },
  display: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
    letterSpacing: -0.7,
    fontVariant: ['tabular-nums'],
  },
  title1: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    letterSpacing: -0.45,
  },
  title2: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
  headline: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  body: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '400',
  },
  bodyMedium: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '500',
  },
  callout: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '500',
  },
  subheadline: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
  },
  caption: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
  },
  eyebrow: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
    letterSpacing: 0.9,
    textTransform: 'uppercase',
  },
  amountLg: {
    fontSize: 20,
    lineHeight: 24,
    fontWeight: '700',
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
  },
  amountMd: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    letterSpacing: -0.2,
    fontVariant: ['tabular-nums'],
  },
  amountSm: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
};

export const MOTION = {
  springSnappy: { damping: 22, stiffness: 320, mass: 0.8 },
  springGentle: { damping: 26, stiffness: 200, mass: 0.9 },
  springBouncy: { damping: 16, stiffness: 280, mass: 0.75 },
  durationFast: 150,
  durationNormal: 240,
  durationSlow: 380,
} as const;

export function getElevation(level: 0 | 1 | 2 | 3, isDark: boolean): ViewStyle {
  if (level === 0) return {};
  if (isDark) {
    return Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: level * 4 },
        shadowOpacity: 0.45,
        shadowRadius: level * 8,
      },
      android: { elevation: level * 3 },
      default: {
        boxShadow: `0 ${level * 4}px ${level * 12}px rgba(0,0,0,0.45)`,
      } as ViewStyle,
    }) as ViewStyle;
  }

  return Platform.select({
    ios: {
      shadowColor: '#09090B',
      shadowOffset: { width: 0, height: level * 3 },
      shadowOpacity: 0.05 + level * 0.025,
      shadowRadius: level * 7,
    },
    android: { elevation: level * 2 },
    default: {
      boxShadow: `0 ${level * 3}px ${level * 10}px rgba(9,9,11,${0.05 + level * 0.02})`,
    } as ViewStyle,
  }) as ViewStyle;
}

export const WALLET_CARD_PALETTES = {
  obsidian: {
    bg: ['#18181C', '#09090B'] as const,
    text: '#FAFAFA',
    muted: 'rgba(250,250,250,0.62)',
    border: 'rgba(255,255,255,0.12)',
  },
  graphite: {
    bg: ['#2C2C32', '#1C1C20'] as const,
    text: '#FAFAFA',
    muted: 'rgba(250,250,250,0.66)',
    border: 'rgba(255,255,255,0.14)',
  },
  jade: {
    bg: ['#164436', '#0D2920'] as const,
    text: '#F2FBF7',
    muted: 'rgba(242,251,247,0.68)',
    border: 'rgba(52,199,150,0.28)',
  },
  porcelain: {
    bg: ['#FFFFFF', '#F1F1F4'] as const,
    text: '#09090B',
    muted: 'rgba(9,9,11,0.58)',
    border: 'rgba(9,9,11,0.10)',
  },
  slate: {
    bg: ['#1E2A3B', '#111824'] as const,
    text: '#F5F8FC',
    muted: 'rgba(245,248,252,0.65)',
    border: 'rgba(130,170,235,0.22)',
  },
  bronze: {
    bg: ['#3A2D1E', '#1F170F'] as const,
    text: '#FCF8F2',
    muted: 'rgba(252,248,242,0.66)',
    border: 'rgba(212,161,94,0.25)',
  },
} as const;
