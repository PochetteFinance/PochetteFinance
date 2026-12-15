import React, { useId } from 'react';
import { Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/components/Typography';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient as SvgLinearGradient,
  Path,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import type { Account, AccountCardIssuer, AccountCardPattern, AccountType } from '@/types/domain';
import {
  useTheme,
  MOTION,
  RADII,
  SPACING,
  TYPOGRAPHY,
  WALLET_CARD_ASPECT_RATIO,
  WALLET_CARD_ISSUERS,
  isWalletIssuerPreset,
  parseWalletCardStyle,
  type WalletCardPalette,
  type WalletChipTone,
} from '@/theme';
import { formatMoney } from '@/utils/money';
import { AppIcon } from '@/utils/icons';
import { haptics } from '@/utils/haptics';
import { WalletIssuerMark } from './WalletIssuerMark';
import { WalletIssuerArt } from './WalletIssuerArt';

// Precomputed vector paths keep card patterns lightweight in scrolling lists.
const GUILLOCHE_PATH = Array.from({ length: 30 }, (_, i) =>
  `M${124 + i * 7} 240 C410 120 ${42 + i * 8} 96 388 ${-70 + i * 6}`,
).join(' ');

const CONTOUR_RADII = [36, 62, 90, 120, 152, 186, 224, 266];

const BRUSHED_LINES_PATH = Array.from({ length: 24 }, (_, i) => {
  const y = 6 + i * 9;
  return `M0 ${y} H340`;
}).join(' ');

const LEDGER_GRID_PATH = [
  ...Array.from({ length: 12 }, (_, i) => `M${120 + i * 20} 0 V208`),
  ...Array.from({ length: 10 }, (_, i) => `M120 ${16 + i * 20} H340`),
].join(' ');

const LEDGER_DOTS: readonly { x: number; y: number }[] = [
  { x: 160, y: 36 },
  { x: 200, y: 36 },
  { x: 240, y: 36 },
  { x: 280, y: 36 },
  { x: 320, y: 36 },
  { x: 180, y: 76 },
  { x: 220, y: 76 },
  { x: 260, y: 76 },
  { x: 300, y: 76 },
  { x: 200, y: 116 },
  { x: 240, y: 116 },
  { x: 280, y: 116 },
  { x: 320, y: 116 },
  { x: 240, y: 156 },
  { x: 280, y: 156 },
];

const EMBLEM_SPOKES = Array.from({ length: 16 }, (_, i) => {
  const angle = (i * Math.PI) / 8;
  const inner = i % 2 === 0 ? 18 : 28;
  const outer = i % 2 === 0 ? 74 : 58;
  const cx = 282;
  const cy = 112;
  return {
    x1: cx + Math.cos(angle) * inner,
    y1: cy + Math.sin(angle) * inner,
    x2: cx + Math.cos(angle) * outer,
    y2: cy + Math.sin(angle) * outer,
    major: i % 2 === 0,
  };
});

const CHIP_STYLES: Record<
  WalletChipTone,
  { fillStart: string; fillEnd: string; stroke: string }
> = {
  gold: {
    fillStart: '#F2DCAA',
    fillEnd: '#C99E52',
    stroke: '#7D5C21',
  },
  silver: {
    fillStart: '#F3F5F8',
    fillEnd: '#B8C1CE',
    stroke: '#5C6675',
  },
  dark: {
    fillStart: '#3F414A',
    fillEnd: '#1E1F24',
    stroke: '#71717A',
  },
};

const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  cash: 'Cash',
  bank: 'Bank',
  debit: 'Debit',
  credit_card: 'Credit Card',
  savings: 'Savings',
  investment: 'Investment',
  asset: 'Asset',
  loan: 'Loan',
  other: 'Account',
};

export interface WalletCardPatternLayerProps {
  pattern: AccountCardPattern;
  palette: WalletCardPalette;
}

export function WalletCardPatternLayer({ pattern, palette }: WalletCardPatternLayerProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const strokeColor = palette.text;
  const accentColor = palette.accent;
  const lineScale = palette.isLight ? 0.72 : 1;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox="0 0 340 208" preserveAspectRatio="xMidYMid slice">
        {pattern === 'guilloche' ? (
          <Path
            d={GUILLOCHE_PATH}
            fill="none"
            stroke={strokeColor}
            strokeOpacity={0.16 * lineScale}
            strokeWidth={0.75}
          />
        ) : null}

        {pattern === 'contour' ? (
          <>
            {CONTOUR_RADII.map((r, idx) => (
              <Circle
                key={r}
                cx={296}
                cy={26}
                r={r}
                fill="none"
                stroke={idx % 2 === 0 ? accentColor : strokeColor}
                strokeOpacity={(idx < 3 ? 0.2 : 0.12) * lineScale}
                strokeWidth={idx === 2 ? 1.1 : 0.75}
              />
            ))}
            <Circle
              cx={36}
              cy={212}
              r={96}
              fill="none"
              stroke={strokeColor}
              strokeOpacity={0.09 * lineScale}
              strokeWidth={0.8}
            />
          </>
        ) : null}

        {pattern === 'geometric' ? (
          <>
            <Defs>
              <SvgLinearGradient id={`geoA-${uid}`} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor={accentColor} stopOpacity={palette.isLight ? 0.14 : 0.22} />
                <Stop offset="1" stopColor={accentColor} stopOpacity={0} />
              </SvgLinearGradient>
              <SvgLinearGradient id={`geoB-${uid}`} x1="1" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={strokeColor} stopOpacity={palette.isLight ? 0.08 : 0.14} />
                <Stop offset="1" stopColor={strokeColor} stopOpacity={0} />
              </SvgLinearGradient>
            </Defs>
            <Polygon points="178,0 340,0 340,142 238,94" fill={`url(#geoA-${uid})`} />
            <Polygon points="238,94 340,142 340,208 148,208" fill={`url(#geoB-${uid})`} />
            <Polygon
              points="116,0 218,0 162,208 74,208"
              fill={strokeColor}
              fillOpacity={palette.isLight ? 0.035 : 0.045}
            />
            <Line
              x1={178}
              y1={0}
              x2={238}
              y2={94}
              stroke={strokeColor}
              strokeOpacity={0.18 * lineScale}
              strokeWidth={0.8}
            />
            <Line
              x1={238}
              y1={94}
              x2={340}
              y2={142}
              stroke={accentColor}
              strokeOpacity={0.22 * lineScale}
              strokeWidth={0.8}
            />
            <Line
              x1={238}
              y1={94}
              x2={148}
              y2={208}
              stroke={strokeColor}
              strokeOpacity={0.13 * lineScale}
              strokeWidth={0.75}
            />
          </>
        ) : null}

        {pattern === 'mesh' ? (
          <>
            <Defs>
              <RadialGradient id={`meshA-${uid}`} cx="82%" cy="18%" r="58%">
                <Stop offset="0" stopColor={accentColor} stopOpacity={palette.isLight ? 0.28 : 0.34} />
                <Stop offset="0.55" stopColor={accentColor} stopOpacity={palette.isLight ? 0.08 : 0.11} />
                <Stop offset="1" stopColor={accentColor} stopOpacity={0} />
              </RadialGradient>
              <RadialGradient id={`meshB-${uid}`} cx="18%" cy="88%" r="52%">
                <Stop offset="0" stopColor={strokeColor} stopOpacity={palette.isLight ? 0.1 : 0.16} />
                <Stop offset="1" stopColor={strokeColor} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect width={340} height={208} fill={`url(#meshA-${uid})`} />
            <Rect width={340} height={208} fill={`url(#meshB-${uid})`} />
            <Path
              d="M150 208 C210 142 268 124 340 72"
              fill="none"
              stroke={accentColor}
              strokeOpacity={0.22 * lineScale}
              strokeWidth={0.9}
            />
            <Path
              d="M188 208 C236 156 286 142 340 104"
              fill="none"
              stroke={strokeColor}
              strokeOpacity={0.14 * lineScale}
              strokeWidth={0.75}
            />
          </>
        ) : null}

        {pattern === 'monolith' ? (
          <>
            <Defs>
              <SvgLinearGradient id={`monoSheen-${uid}`} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#FFFFFF" stopOpacity={palette.isLight ? 0.42 : 0.14} />
                <Stop offset="0.38" stopColor="#FFFFFF" stopOpacity={0} />
                <Stop offset="0.72" stopColor="#FFFFFF" stopOpacity={palette.isLight ? 0.2 : 0.07} />
                <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
              </SvgLinearGradient>
            </Defs>
            <Path
              d={BRUSHED_LINES_PATH}
              fill="none"
              stroke={strokeColor}
              strokeOpacity={palette.isLight ? 0.045 : 0.055}
              strokeWidth={0.7}
            />
            <Polygon points="150,0 264,0 170,208 56,208" fill={`url(#monoSheen-${uid})`} />
            <Line
              x1={22}
              y1={192}
              x2={318}
              y2={192}
              stroke={accentColor}
              strokeOpacity={0.22 * lineScale}
              strokeWidth={0.75}
            />
          </>
        ) : null}

        {pattern === 'grid' ? (
          <>
            <Path
              d={LEDGER_GRID_PATH}
              fill="none"
              stroke={strokeColor}
              strokeOpacity={0.075 * lineScale}
              strokeWidth={0.65}
            />
            {LEDGER_DOTS.map((pt) => (
              <Circle
                key={`${pt.x}-${pt.y}`}
                cx={pt.x}
                cy={pt.y}
                r={1.35}
                fill={accentColor}
                fillOpacity={0.28 * lineScale}
              />
            ))}
            <Path
              d="M306 20 H322 V36 M322 172 V188 H306"
              fill="none"
              stroke={accentColor}
              strokeOpacity={0.32 * lineScale}
              strokeWidth={1.1}
            />
          </>
        ) : null}

        {pattern === 'ribbon' ? (
          <>
            <Defs>
              <SvgLinearGradient id={`ribA-${uid}`} x1="0" y1="1" x2="1" y2="0">
                <Stop offset="0" stopColor={accentColor} stopOpacity={0} />
                <Stop offset="0.5" stopColor={accentColor} stopOpacity={palette.isLight ? 0.16 : 0.22} />
                <Stop offset="1" stopColor={strokeColor} stopOpacity={palette.isLight ? 0.06 : 0.12} />
              </SvgLinearGradient>
            </Defs>
            <Path
              d="M84 208 C166 154 226 88 340 14 L340 76 C248 134 196 172 138 208 Z"
              fill={`url(#ribA-${uid})`}
            />
            <Path
              d="M158 208 C222 164 274 126 340 88 L340 132 C284 162 246 184 206 208 Z"
              fill={strokeColor}
              fillOpacity={palette.isLight ? 0.05 : 0.08}
            />
            <Path
              d="M84 208 C166 154 226 88 340 14"
              fill="none"
              stroke={accentColor}
              strokeOpacity={0.28 * lineScale}
              strokeWidth={0.9}
            />
            <Path
              d="M138 208 C196 172 248 134 340 76"
              fill="none"
              stroke={strokeColor}
              strokeOpacity={0.16 * lineScale}
              strokeWidth={0.75}
            />
          </>
        ) : null}

        {pattern === 'emblem' ? (
          <>
            <Circle
              cx={282}
              cy={112}
              r={74}
              fill="none"
              stroke={accentColor}
              strokeOpacity={0.18 * lineScale}
              strokeWidth={0.85}
            />
            <Circle
              cx={282}
              cy={112}
              r={50}
              fill="none"
              stroke={strokeColor}
              strokeOpacity={0.14 * lineScale}
              strokeWidth={0.75}
            />
            <Circle
              cx={282}
              cy={112}
              r={20}
              fill="none"
              stroke={accentColor}
              strokeOpacity={0.26 * lineScale}
              strokeWidth={0.9}
            />
            {EMBLEM_SPOKES.map((s, idx) => (
              <Line
                key={idx}
                x1={s.x1}
                y1={s.y1}
                x2={s.x2}
                y2={s.y2}
                stroke={s.major ? accentColor : strokeColor}
                strokeOpacity={(s.major ? 0.22 : 0.12) * lineScale}
                strokeWidth={s.major ? 0.9 : 0.65}
              />
            ))}
          </>
        ) : null}

      </Svg>
    </View>
  );
}

/**
 * Unified HeroCard-matched floating studio shadow for all account cards.
 * Must be applied to an unclipped outer chassis View (never with overflow: 'hidden').
 */
export function getWalletCardShadow(isDark: boolean, compact = false): ViewStyle {
  if (Platform.OS === 'web') {
    return {
      boxShadow: isDark
        ? compact
          ? '0 8px 18px -6px rgba(0, 0, 0, 0.72)'
          : '0 20px 38px -10px rgba(0, 0, 0, 0.85), 0 8px 18px -4px rgba(0, 0, 0, 0.65)'
        : compact
          ? '0 8px 16px -6px rgba(9, 10, 14, 0.28), 0 2px 4px rgba(9, 10, 14, 0.14)'
          : '0 20px 36px -8px rgba(9, 10, 14, 0.38), 0 8px 16px -4px rgba(9, 10, 14, 0.24), 0 2px 4px rgba(9, 10, 14, 0.14)',
    } as ViewStyle;
  }

  return {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: compact ? 6 : 14 },
    shadowOpacity: isDark ? (compact ? 0.48 : 0.68) : compact ? 0.22 : 0.32,
    shadowRadius: compact ? 10 : 22,
    elevation: compact ? 6 : 14,
  };
}

export interface WalletCard3DSurfaceTokens {
  chassisBg: string;
  outerBorderTop: string;
  outerBorderSide: string;
  outerBorderBottom: string;
  bevelTop: string;
  bevelSide: string;
  bevelBottom: string;
  sheenColors: readonly [string, string, ...string[]];
  sheenLocations: readonly [number, number, ...number[]];
  edgeDepth: number;
}

const ISSUER_3D_TOKENS: Record<
  AccountCardIssuer,
  {
    chassisBg: string;
    outerBorderTop: string;
    outerBorderSide: string;
    outerBorderBottom: string;
    bevelTop: string;
    bevelSide: string;
    bevelBottom: string;
    isLight?: boolean;
  }
> = {
  whish: {
    chassisBg: '#6A042C',
    outerBorderTop: 'rgba(255, 165, 180, 0.56)',
    outerBorderSide: 'rgba(255, 115, 150, 0.28)',
    outerBorderBottom: '#42021A',
    bevelTop: 'rgba(255, 225, 232, 0.42)',
    bevelSide: 'rgba(255, 190, 205, 0.16)',
    bevelBottom: 'rgba(60, 2, 22, 0.36)',
  },
  blom: {
    chassisBg: '#004078',
    outerBorderTop: 'rgba(145, 218, 255, 0.54)',
    outerBorderSide: 'rgba(90, 185, 245, 0.26)',
    outerBorderBottom: '#00264A',
    bevelTop: 'rgba(215, 242, 255, 0.42)',
    bevelSide: 'rgba(165, 220, 255, 0.16)',
    bevelBottom: 'rgba(0, 32, 66, 0.36)',
  },
  'bank-audi': {
    chassisBg: '#15185A',
    outerBorderTop: 'rgba(155, 168, 255, 0.50)',
    outerBorderSide: 'rgba(120, 134, 240, 0.24)',
    outerBorderBottom: '#0C0E38',
    bevelTop: 'rgba(214, 220, 255, 0.38)',
    bevelSide: 'rgba(170, 180, 255, 0.14)',
    bevelBottom: 'rgba(10, 12, 52, 0.38)',
  },
  byblos: {
    chassisBg: '#565654',
    outerBorderTop: 'rgba(255, 255, 255, 0.24)',
    outerBorderSide: 'rgba(255, 255, 255, 0.12)',
    outerBorderBottom: '#343432',
    bevelTop: 'rgba(255, 255, 255, 0.22)',
    bevelSide: 'rgba(255, 255, 255, 0.09)',
    bevelBottom: 'rgba(28, 28, 26, 0.34)',
    isLight: true,
  },
  omt: {
    chassisBg: '#252106',
    outerBorderTop: 'rgba(245, 224, 132, 0.44)',
    outerBorderSide: 'rgba(220, 196, 102, 0.22)',
    outerBorderBottom: '#121002',
    bevelTop: 'rgba(255, 240, 170, 0.34)',
    bevelSide: 'rgba(235, 212, 128, 0.14)',
    bevelBottom: 'rgba(16, 14, 2, 0.42)',
  },
};

const CUSTOM_CHASSIS_BG: Record<string, { chassisBg: string; borderBottom: string }> = {
  Obsidian: { chassisBg: '#191A20', borderBottom: '#0B0B0E' },
  Graphite: { chassisBg: '#202128', borderBottom: '#101116' },
  Porcelain: { chassisBg: '#B8BFC9', borderBottom: '#8F98A6' },
  Platinum: { chassisBg: '#8792A2', borderBottom: '#636D7C' },
  Champagne: { chassisBg: '#9A7F4F', borderBottom: '#715B34' },
  Jade: { chassisBg: '#0B3A2C', borderBottom: '#051F17' },
  Ocean: { chassisBg: '#083842', borderBottom: '#041E24' },
  Slate: { chassisBg: '#16263D', borderBottom: '#0B1422' },
  Royal: { chassisBg: '#102460', borderBottom: '#081338' },
  Amethyst: { chassisBg: '#2C125E', borderBottom: '#170836' },
  Crimson: { chassisBg: '#470B1C', borderBottom: '#29050F' },
  Cerise: { chassisBg: '#5A0729', borderBottom: '#360318' },
  Rose: { chassisBg: '#4E2030', borderBottom: '#2E111B' },
  Bronze: { chassisBg: '#3D2314', borderBottom: '#221209' },
  Copper: { chassisBg: '#571F0A', borderBottom: '#331104' },
};

/**
 * Computes machined 3D chassis, directional outer rim, CNC inner bevel, studio sheen,
 * and edge vignette tokens calibrated for each issuer artwork and custom palette.
 */
export function getWalletCard3DTokens(
  palette: WalletCardPalette,
  issuerArt: AccountCardIssuer | null,
  isDark: boolean,
): WalletCard3DSurfaceTokens {
  if (issuerArt) {
    const t = ISSUER_3D_TOKENS[issuerArt];
    return {
      chassisBg: t.chassisBg,
      outerBorderTop: t.outerBorderTop,
      outerBorderSide: t.outerBorderSide,
      outerBorderBottom: t.outerBorderBottom,
      bevelTop: t.bevelTop,
      bevelSide: t.bevelSide,
      bevelBottom: t.bevelBottom,
      sheenColors: t.isLight
        ? [
            'rgba(255, 255, 255, 0.22)',
            'rgba(255, 255, 255, 0.02)',
            'rgba(0, 0, 0, 0.12)',
          ]
        : [
            'rgba(255, 255, 255, 0.11)',
            'rgba(255, 255, 255, 0.0)',
            'rgba(0, 0, 0, 0.12)',
          ],
      sheenLocations: [0, 0.44, 1],
      edgeDepth: t.isLight ? 0.22 : 0.34,
    };
  }

  const chassis = CUSTOM_CHASSIS_BG[palette.label] ?? {
    chassisBg: palette.bg[2],
    borderBottom: '#08090C',
  };

  if (palette.isLight) {
    return {
      chassisBg: chassis.chassisBg,
      outerBorderTop: isDark ? 'rgba(255, 255, 255, 0.24)' : 'rgba(15, 23, 42, 0.14)',
      outerBorderSide: isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(15, 23, 42, 0.12)',
      outerBorderBottom: chassis.borderBottom,
      bevelTop: 'rgba(255, 255, 255, 0.34)',
      bevelSide: 'rgba(255, 255, 255, 0.16)',
      bevelBottom: 'rgba(15, 23, 42, 0.20)',
      sheenColors: [
        'rgba(255, 255, 255, 0.34)',
        'rgba(255, 255, 255, 0.03)',
        'rgba(255, 255, 255, 0.14)',
        'rgba(15, 23, 42, 0.10)',
      ],
      sheenLocations: [0, 0.32, 0.62, 1],
      edgeDepth: 0.2,
    };
  }

  return {
    chassisBg: chassis.chassisBg,
    outerBorderTop: isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(15, 23, 42, 0.18)',
    outerBorderSide: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.20)',
    outerBorderBottom: chassis.borderBottom,
    bevelTop: 'rgba(255, 255, 255, 0.13)',
    bevelSide: 'rgba(255, 255, 255, 0.05)',
    bevelBottom: 'rgba(0, 0, 0, 0.34)',
    sheenColors: [
      'rgba(255, 255, 255, 0.14)',
      'rgba(255, 255, 255, 0.02)',
      'rgba(0, 0, 0, 0.08)',
      'rgba(0, 0, 0, 0.24)',
    ],
    sheenLocations: [0, 0.32, 0.68, 1],
    edgeDepth: 0.62,
  };
}

export interface WalletCardProps {
  account: Account;
  masked?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  compact?: boolean;
  fullWidth?: boolean;
  artworkOnly?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function WalletCard({
  account,
  masked = false,
  onPress,
  onLongPress,
  compact = false,
  fullWidth = false,
  artworkOnly = false,
  style,
}: WalletCardProps) {
  const { colors, isDark, reducedMotion } = useTheme();
  const pressProgress = useSharedValue(0);
  const chipGradId = `chip-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const selection = parseWalletCardStyle(account.cardStyle);
  const { palette, pattern, issuer } = selection;
  const artworkIssuer = isWalletIssuerPreset(selection) ? issuer : null;
  const chipPalette = CHIP_STYLES[palette.chipTone];
  const surface3D = getWalletCard3DTokens(palette, artworkIssuer, isDark);
  const shadowStyle = getWalletCardShadow(isDark, compact);
  const cardRadius = compact ? RADII.md : RADII.lg;

  const animStyle = useAnimatedStyle(() => {
    const p = pressProgress.value;
    return {
      transform: [
        { perspective: 900 },
        { translateY: p * 2 },
        { rotateX: `${p * 2.2}deg` },
        { scale: 1 - p * 0.025 },
      ],
    };
  });

  const isCreditCard = account.type === 'credit_card';
  const creditLimit = account.creditLimitMinor ?? 0;
  const usedMinor = isCreditCard ? Math.max(0, -account.currentBalanceMinor) : 0;
  const utilizationPct =
    isCreditCard && creditLimit > 0 ? Math.min(100, Math.round((usedMinor / creditLimit) * 100)) : null;

  const cardWidth = fullWidth ? styles.fullWidth : compact ? styles.compactWidth : styles.standardWidth;
  const showHardwareRow = !compact && ['credit_card', 'bank', 'debit'].includes(account.type);

  const nameColor = artworkIssuer ? '#FAFAFA' : palette.muted;
  const balanceColor = artworkIssuer ? '#FFFFFF' : palette.text;
  const artTextShadow = artworkIssuer && styles.artTextShadow;
  const accountDetails = (
    <View style={[styles.accountDetails, compact && styles.accountDetailsCompact]} pointerEvents="none">
      <Text style={[styles.name, { color: nameColor }, artTextShadow]} numberOfLines={1}>
        {account.name}
      </Text>
      <Text
        style={[
          compact ? TYPOGRAPHY.amountLg : styles.balanceText,
          { color: balanceColor, fontVariant: ['tabular-nums'] },
          artTextShadow,
        ]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.72}
      >
        {formatMoney(account.currentBalanceMinor, account.currencyCode, { masked })}
      </Text>
    </View>
  );

  const creditDetails = utilizationPct !== null ? (
    <View style={styles.creditBarWrap}>
      <View style={styles.creditLabels}>
        <Text style={[styles.creditCaption, { color: colors.textSecondary }]}>Credit used</Text>
        <Text style={[styles.creditCaption, { color: colors.textPrimary, fontVariant: ['tabular-nums'] }]}>
          {masked ? '••%' : `${utilizationPct}%`}
        </Text>
      </View>
      <View style={[styles.creditTrack, { backgroundColor: colors.border }]}>
        {!masked && (
          <View
            style={[
              styles.creditFill,
              {
                width: `${utilizationPct}%`,
                backgroundColor: utilizationPct >= 80 ? '#F06464' : utilizationPct >= 50 ? '#E8AD38' : '#34C796',
              },
            ]}
          />
        )}
      </View>
    </View>
  ) : null;

  const customArtwork = !artworkIssuer && (
    <LinearGradient
      colors={[palette.bg[0], palette.bg[1], palette.bg[2]]}
      locations={[0, 0.52, 1]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[
        StyleSheet.absoluteFill,
        styles.customSurface,
        !compact && styles.standardPadding,
      ]}
    >
      <WalletCardPatternLayer pattern={pattern} palette={palette} />
      <View style={styles.topRow}>
        {issuer ? (
          <WalletIssuerMark issuer={issuer} small={compact} />
        ) : (
          <View
            style={[
              styles.iconCircle,
              {
                backgroundColor: palette.isLight
                  ? 'rgba(9,9,11,0.065)'
                  : 'rgba(255,255,255,0.11)',
                borderColor: palette.isLight
                  ? 'rgba(9,9,11,0.08)'
                  : 'rgba(255,255,255,0.12)',
              },
            ]}
          >
            <AppIcon name={account.icon} size={17} color={palette.text} />
          </View>
        )}

        <View style={styles.topMeta}>
          <Text style={[styles.typeLabel, { color: palette.muted }]} numberOfLines={1}>
            {ACCOUNT_TYPE_LABELS[account.type]}
          </Text>
          <View
            style={[
              styles.currencyTag,
              {
                borderColor: palette.border,
                backgroundColor: palette.isLight
                  ? 'rgba(9,9,11,0.05)'
                  : 'rgba(255,255,255,0.09)',
              },
            ]}
          >
            <Text style={[styles.currencyText, { color: palette.text }]}>
              {account.currencyCode.toUpperCase()}
            </Text>
          </View>
        </View>
      </View>

      {showHardwareRow ? (
        <View style={[styles.hardwareRow, utilizationPct !== null && styles.creditHardwareRow]}>
          <Svg width={utilizationPct === null ? 40 : 32} height={utilizationPct === null ? 30 : 24} viewBox="0 0 40 30">
            <Defs>
              <SvgLinearGradient id={chipGradId} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor={chipPalette.fillStart} />
                <Stop offset="1" stopColor={chipPalette.fillEnd} />
              </SvgLinearGradient>
            </Defs>
            <Rect width={40} height={30} rx={6} fill={`url(#${chipGradId})`} />
            <Path
              d="M12 0v7q0 3 3 3h10q3 0 3-3V0M12 30v-7q0-3 3-3h10q3 0 3 3v7M0 10h15v10H0M40 10H25v10h15"
              stroke={chipPalette.stroke}
              strokeWidth={0.85}
              fill="none"
            />
          </Svg>

          {/* Subtle contactless NFC wave indicator */}
          <Svg width={18} height={18} viewBox="0 0 24 24">
            <Path
              d="M7.5 9.2a4.5 4.5 0 0 1 0 5.6M11 6.8a8 8 0 0 1 0 10.4M14.5 4.5a11.5 11.5 0 0 1 0 15"
              fill="none"
              stroke={palette.muted}
              strokeWidth={1.7}
              strokeLinecap="round"
            />
          </Svg>
        </View>
      ) : null}

    </LinearGradient>
  );

  const cardBody = (
    <View style={cardWidth}>
      {/* Unclipped 3D physical chassis: holds the studio drop shadow, outer rim, and bottom edge thickness */}
      <View
        style={[
          styles.shadowChassis,
          shadowStyle,
          {
            borderRadius: cardRadius,
            backgroundColor: surface3D.chassisBg,
            borderTopColor: surface3D.outerBorderTop,
            borderLeftColor: surface3D.outerBorderSide,
            borderRightColor: surface3D.outerBorderSide,
            borderBottomColor: surface3D.outerBorderBottom,
            paddingBottom: compact ? 2 : 3,
          },
        ]}
      >
        <View
          style={[
            styles.cardFrame,
            {
              borderRadius: cardRadius - 1,
              backgroundColor: surface3D.chassisBg,
            },
          ]}
        >
          {/* Layer 1: Card Artwork or Custom Surface */}
          {artworkIssuer ? <WalletIssuerArt issuer={artworkIssuer} fill /> : customArtwork}

          {/* Layer 2: Material-Calibrated Diagonal Studio Specular Sheen */}
          <LinearGradient
            pointerEvents="none"
            colors={surface3D.sheenColors}
            locations={surface3D.sheenLocations}
            start={{ x: 0.06, y: 0 }}
            end={{ x: 0.94, y: 1 }}
            style={StyleSheet.absoluteFill}
          />

          {/* Layer 3: Sculpted 3D Inner Edge Depth Vignette */}
          {surface3D.edgeDepth > 0 ? (
            <>
              <LinearGradient
                pointerEvents="none"
                colors={[
                  'rgba(0, 0, 0, 0)',
                  'rgba(0, 0, 0, 0)',
                  `rgba(0, 0, 0, ${(0.36 * surface3D.edgeDepth).toFixed(2)})`,
                ]}
                locations={[0, 0.74, 1]}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              <LinearGradient
                pointerEvents="none"
                colors={[
                  `rgba(0, 0, 0, ${(0.24 * surface3D.edgeDepth).toFixed(2)})`,
                  'rgba(0, 0, 0, 0)',
                  'rgba(0, 0, 0, 0)',
                  `rgba(0, 0, 0, ${(0.26 * surface3D.edgeDepth).toFixed(2)})`,
                ]}
                locations={[0, 0.08, 0.92, 1]}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={StyleSheet.absoluteFill}
              />
            </>
          ) : null}

          {/* Layer 4: Foreground Account Name & Balance */}
          {!artworkOnly && accountDetails}

          {/* Layer 5: CNC-Chamfered Inner Metallic/Material Bevel Rim */}
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              styles.innerBevel,
              {
                borderRadius: cardRadius - 1,
                borderTopColor: surface3D.bevelTop,
                borderLeftColor: surface3D.bevelSide,
                borderRightColor: surface3D.bevelSide,
                borderBottomColor: surface3D.bevelBottom,
              },
            ]}
          />
        </View>
      </View>
      {!artworkOnly && creditDetails}
    </View>
  );

  if (!onPress && !onLongPress) {
    return <View style={style}>{cardBody}</View>;
  }

  return (
    <Animated.View style={[animStyle, style]}>
      <Pressable
        onPress={() => {
          haptics.selection();
          onPress?.();
        }}
        onLongPress={() => {
          if (onLongPress) {
            haptics.medium();
            onLongPress();
          }
        }}
        onPressIn={() => {
          if (!reducedMotion) {
            pressProgress.set(withSpring(1, MOTION.springSnappy));
          }
        }}
        onPressOut={() => {
          if (!reducedMotion) {
            pressProgress.set(withSpring(0, MOTION.springSnappy));
          }
        }}
        accessibilityRole="button"
        accessibilityLabel={`${account.name}, ${issuer ? WALLET_CARD_ISSUERS[issuer].label + ', ' : ''}${ACCOUNT_TYPE_LABELS[account.type]} account`}
      >
        {cardBody}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  shadowChassis: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    paddingBottom: 3,
  },
  cardFrame: {
    aspectRatio: WALLET_CARD_ASPECT_RATIO,
    borderRadius: RADII.lg - 1,
    overflow: 'hidden',
    position: 'relative',
  },
  customSurface: {
    padding: SPACING.md,
    overflow: 'hidden',
  },
  innerBevel: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 1,
  },
  standardWidth: {
    width: 314,
  },
  compactWidth: {
    width: 212,
  },
  fullWidth: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  standardPadding: {
    padding: SPACING.lg,
  },
  accountDetails: {
    position: 'absolute',
    left: SPACING.lg,
    right: '37%',
    bottom: SPACING.lg,
    gap: 3,
  },
  accountDetailsCompact: {
    left: SPACING.md,
    bottom: SPACING.md,
  },
  artTextShadow: {
    textShadowColor: '#000000',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  typeLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    flexShrink: 1,
  },
  currencyTag: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  currencyText: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  hardwareRow: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  creditHardwareRow: {
    marginTop: SPACING.xs,
  },
  name: {
    fontSize: 13.5,
    fontWeight: '500',
    flexShrink: 1,
  },
  balanceText: {
    fontFamily: 'DMSansBold',
    fontSize: 29,
    lineHeight: 36,
    letterSpacing: -0.6,
  },
  creditBarWrap: {
    marginTop: 8,
    paddingHorizontal: SPACING.xs,
    gap: 4,
  },
  creditLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  creditCaption: {
    fontSize: 11,
    fontWeight: '500',
  },
  creditTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  creditFill: {
    height: '100%',
    borderRadius: 2,
  },
});
