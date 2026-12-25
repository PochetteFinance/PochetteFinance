import { Platform, type TextStyle, type ViewStyle } from 'react-native';
import type { AccentPreset } from '@/types/domain';

export interface AccentPalette {
  light: string;
  dark: string;
  lightPressed: string;
  darkPressed: string;
  lightDarker: string;
  darkDarker: string;
  lightDarkerPressed: string;
  darkDarkerPressed: string;
  lightSoft: string;
  darkSoft: string;
  lightOnAccent: string;
  darkOnAccent: string;
  label: string;
}

export const ACCENT_PRESETS: Record<AccentPreset, AccentPalette> = {
  jade: {
    light: '#087654',
    dark: '#34C796',
    lightPressed: '#065E43',
    darkPressed: '#28AD81',
    lightDarker: '#044A34',
    darkDarker: '#1A6B50',
    lightDarkerPressed: '#033827',
    darkDarkerPressed: '#13543E',
    lightSoft: 'rgba(31, 138, 101, 0.10)',
    darkSoft: 'rgba(52, 199, 150, 0.14)',
    lightOnAccent: '#FFFFFF',
    darkOnAccent: '#041A12',
    label: 'Jade',
  },
  slate: {
    light: '#2E6BC6',
    dark: '#5E9EFF',
    lightPressed: '#2457A6',
    darkPressed: '#4787EB',
    lightDarker: '#1B4382',
    darkDarker: '#25539E',
    lightDarkerPressed: '#143366',
    darkDarkerPressed: '#1D4280',
    lightSoft: 'rgba(46, 107, 198, 0.10)',
    darkSoft: 'rgba(94, 158, 255, 0.14)',
    lightOnAccent: '#FFFFFF',
    darkOnAccent: '#071426',
    label: 'Slate',
  },
  bronze: {
    light: '#9E6E33',
    dark: '#D4A15E',
    lightPressed: '#825928',
    darkPressed: '#BE8B49',
    lightDarker: '#66451D',
    darkDarker: '#7A5424',
    lightDarkerPressed: '#503515',
    darkDarkerPressed: '#63431B',
    lightSoft: 'rgba(158, 110, 51, 0.11)',
    darkSoft: 'rgba(212, 161, 94, 0.14)',
    lightOnAccent: '#FFFFFF',
    darkOnAccent: '#1D1306',
    label: 'Bronze',
  },
  graphite: {
    light: '#18181B',
    dark: '#F4F4F5',
    lightPressed: '#27272A',
    darkPressed: '#D4D4D8',
    lightDarker: '#09090B',
    darkDarker: '#52525B',
    lightDarkerPressed: '#000000',
    darkDarkerPressed: '#3F3F46',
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
  accentPressed: string;
  accentDarker: string;
  accentDarkerPressed: string;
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
  const accentPressed = isDark ? accentDef.darkPressed : accentDef.lightPressed;
  const accentDarker = isDark ? accentDef.darkDarker : accentDef.lightDarker;
  const accentDarkerPressed = isDark ? accentDef.darkDarkerPressed : accentDef.lightDarkerPressed;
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
      accentPressed,
      accentDarker,
      accentDarkerPressed,
      accentSoft,
      onAccent,
      income: '#34C796',
      incomeSoft: 'rgba(52, 199, 150, 0.13)',
      expense: '#D94141',
      expenseSoft: 'rgba(217, 65, 65, 0.14)',
      warning: '#E8AD38',
      warningSoft: 'rgba(232, 173, 56, 0.14)',
      transfer: '#7D89E8',
      transferSoft: 'rgba(125, 137, 232, 0.14)',
      chartPrimary: accent,
      chartSecondary: '#D4D4D8',
      chartMuted: '#3F3F46',
      chartGrid: 'rgba(255, 255, 255, 0.07)',
      chartSeries: [accent, '#D7EAE6', '#73AFB1', '#93B6A4', '#698995', '#98CED4', '#527574'],
      scrim: 'rgba(0, 0, 0, 0.72)',
    };
  }

  return {
    isDark: false,
    background: '#FFFFFF',
    surface: '#FFFFFF',
    surfaceElevated: '#FFFFFF',
    surfaceSubtle: '#FFFFFF',
    surfacePressed: '#E6E6EB',
    dockBackground: '#FFFFFF',
    dockBorder: 'rgba(9, 9, 11, 0.08)',
    border: 'rgba(9, 9, 11, 0.07)',
    borderStrong: 'rgba(9, 9, 11, 0.14)',
    hairline: 'rgba(9, 9, 11, 0.055)',
    textPrimary: '#09090B',
    textSecondary: '#52525B',
    textTertiary: '#707078',
    textInverse: '#FAFAFA',
    accent,
    accentPressed,
    accentDarker,
    accentDarkerPressed,
    accentSoft,
    onAccent,
    income: '#087654',
    incomeSoft: 'rgba(31, 138, 101, 0.10)',
    expense: '#B82828',
    expenseSoft: 'rgba(184, 40, 40, 0.10)',
    warning: '#B97A10',
    warningSoft: 'rgba(185, 122, 16, 0.11)',
    transfer: '#4F5BD5',
    transferSoft: 'rgba(79, 91, 213, 0.10)',
    chartPrimary: accent,
    chartSecondary: '#27272A',
    chartMuted: '#D4D4D8',
    chartGrid: 'rgba(9, 9, 11, 0.06)',
    chartSeries: [accent, '#183D40', '#57928B', '#477084', '#89B6AB', '#688C98', '#ACCAC2'],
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
  pageTitle: {
    fontFamily: 'MontserratExtraBold',
    fontSize: 30,
    lineHeight: 38,
    letterSpacing: -1.1,
  },
  heroBalance: {
    fontSize: 40,
    lineHeight: 46,
    fontFamily: 'DMSansBold',
    letterSpacing: -1.4,
    fontVariant: ['tabular-nums'],
  },
  display: {
    fontSize: 32,
    lineHeight: 40,
    fontFamily: 'DMSansBold',
    letterSpacing: -0.7,
    fontVariant: ['tabular-nums'],
  },
  title1: {
    fontSize: 22,
    lineHeight: 28,
    fontFamily: 'DMSansBold',
    letterSpacing: -0.45,
  },
  title2: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
  title3: {
    fontSize: 17,
    lineHeight: 23,
    fontWeight: '600',
    letterSpacing: -0.25,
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
  captionMedium: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
  },
  eyebrow: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
    letterSpacing: 0.15,
  },
  amountLg: {
    fontSize: 20,
    lineHeight: 24,
    fontFamily: 'DMSansBold',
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
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: level * 3 },
      shadowOpacity: 0.06 + level * 0.025,
      shadowRadius: level * 8,
    },
    android: {
      elevation: level === 1 ? 2 : level === 2 ? 4 : 8,
      shadowColor: 'rgba(15, 23, 42, 0.24)',
    },
    default: {
      boxShadow: `0 ${level * 3}px ${level * 10}px rgba(9,9,11,${0.05 + level * 0.02})`,
    } as ViewStyle,
  }) as ViewStyle;
}

export * from './cardStyles';
