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
import type { InvestmentAccountMode } from '@/types/investments';
import { useInvestmentStore } from '@/store/useInvestmentStore';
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

// Circuit: PCB traces radiating from edges/corners with terminal pads, keeping center clean.
const CIRCUIT_PRIMARY_PATH = [
  'M0 24 H34 L50 40 H80',
  'M0 48 H22 L38 64 H62 L74 76',
  'M0 92 H20 L34 106 V130 L48 144 H84',
  'M0 156 H22 L38 172 H68 L84 156 H108',
  'M0 184 H42 L58 200 H96',
  'M94 0 V20 L110 36 H134',
  'M228 0 V22 L212 38 H194',
  'M340 20 H292 L274 38 H246',
  'M340 44 H304 L288 60 H258 L244 74',
  'M340 104 H308 L292 120 H268 L254 134',
  'M340 146 H288 L272 162 H238',
  'M340 174 H302 L284 192 H252',
  'M138 208 V184 L154 168',
  'M198 208 V182 L214 166 H232',
].join(' ');

const CIRCUIT_SECONDARY_PATH = [
  'M0 68 H16 L30 82 V106 L18 118 H0',
  'M0 132 H30 L44 146 V174',
  'M148 0 V24 L160 36',
  'M186 0 V18 L174 30',
  'M340 72 H298 L282 88 V110 L296 124 H340',
  'M170 208 V176',
  'M340 194 H316 L304 206',
].join(' ');

const CIRCUIT_NODES: readonly { x: number; y: number; accent?: boolean }[] = [
  { x: 80, y: 40, accent: true },
  { x: 74, y: 76 },
  { x: 84, y: 144, accent: true },
  { x: 108, y: 156 },
  { x: 96, y: 200 },
  { x: 44, y: 174 },
  { x: 134, y: 36 },
  { x: 160, y: 36 },
  { x: 174, y: 30 },
  { x: 194, y: 38, accent: true },
  { x: 246, y: 38, accent: true },
  { x: 244, y: 74 },
  { x: 254, y: 134, accent: true },
  { x: 238, y: 162 },
  { x: 252, y: 192 },
  { x: 154, y: 168 },
  { x: 170, y: 176 },
  { x: 232, y: 166, accent: true },
];

// Orbit: Tilted concentric elliptical orbits with mathematically placed satellite dots.
function buildRotatedEllipsePath(cx: number, cy: number, rx: number, ry: number, deg: number): string {
  const rad = (deg * Math.PI) / 180;
  const dx = rx * Math.cos(rad);
  const dy = rx * Math.sin(rad);
  const x1 = (cx + dx).toFixed(1);
  const y1 = (cy + dy).toFixed(1);
  const x2 = (cx - dx).toFixed(1);
  const y2 = (cy - dy).toFixed(1);
  return `M${x1} ${y1} A${rx} ${ry} ${deg} 1 0 ${x2} ${y2} A${rx} ${ry} ${deg} 1 0 ${x1} ${y1}`;
}

function pointOnRotatedEllipse(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  deg: number,
  thetaDeg: number,
): { x: number; y: number } {
  const rad = (deg * Math.PI) / 180;
  const t = (thetaDeg * Math.PI) / 180;
  return {
    x: cx + rx * Math.cos(t) * Math.cos(rad) - ry * Math.sin(t) * Math.sin(rad),
    y: cy + rx * Math.cos(t) * Math.sin(rad) + ry * Math.sin(t) * Math.cos(rad),
  };
}

const ORBIT_RINGS = [
  { cx: 244, cy: 100, rx: 148, ry: 68, deg: -24, opacity: 0.16, width: 0.85 },
  { cx: 248, cy: 102, rx: 118, ry: 50, deg: -24, opacity: 0.22, width: 0.95, accent: true },
  { cx: 252, cy: 104, rx: 88, ry: 34, deg: -24, opacity: 0.18, width: 0.85 },
  { cx: 256, cy: 106, rx: 56, ry: 20, deg: -24, opacity: 0.26, width: 0.9, accent: true },
  { cx: 162, cy: 126, rx: 140, ry: 122, deg: -12, opacity: 0.14, width: 0.8 },
  { cx: 196, cy: 118, rx: 142, ry: 108, deg: -18, opacity: 0.11, width: 0.75 },
].map((ring) => ({
  ...ring,
  d: buildRotatedEllipsePath(ring.cx, ring.cy, ring.rx, ring.ry, ring.deg),
}));

const ORBIT_SATELLITES: readonly { x: number; y: number; r: number; accent?: boolean }[] = [
  { ...pointOnRotatedEllipse(162, 126, 140, 122, -12, 178), r: 3.8, accent: true },
  { ...pointOnRotatedEllipse(196, 118, 142, 108, -18, 148), r: 2.6 },
  { ...pointOnRotatedEllipse(244, 100, 148, 68, -24, 198), r: 2.8, accent: true },
  { ...pointOnRotatedEllipse(248, 102, 118, 50, -24, 118), r: 2.3 },
  { ...pointOnRotatedEllipse(252, 104, 88, 34, -24, 240), r: 2.1, accent: true },
  { ...pointOnRotatedEllipse(256, 106, 56, 20, -24, 340), r: 1.8 },
];

// Strata: Flowing horizontal sedimentary contour waves.
const STRATA_WAVES = Array.from({ length: 15 }, (_, i) => {
  const baseY = 12 + i * 13.5;
  const amp1 = 10 + Math.sin(i * 0.55) * 6;
  const amp2 = 11 + Math.cos(i * 0.45) * 6;
  const shift = (i % 4) * 8;
  return `M-8 ${(baseY + amp1 * 0.3).toFixed(1)} C${74 + shift} ${(baseY - amp1).toFixed(1)} ${132 + shift} ${(baseY + amp2).toFixed(1)} 192 ${(baseY - amp1 * 0.4).toFixed(1)} C246 ${(baseY - amp2).toFixed(1)} 296 ${(baseY + amp1 * 0.85).toFixed(1)} 348 ${(baseY - amp2 * 0.35).toFixed(1)}`;
});
const STRATA_PRIMARY_PATH = STRATA_WAVES.filter((_, i) => i % 2 === 0).join(' ');
const STRATA_SECONDARY_PATH = STRATA_WAVES.filter((_, i) => i % 2 === 1).join(' ');

// Vertex: Geometric constellation mesh concentrated in opposite corners.
const VERTEX_POINTS: readonly { x: number; y: number }[] = [
  // Bottom-left cluster (0..11)
  { x: 6, y: 74 },
  { x: 42, y: 98 },
  { x: 18, y: 124 },
  { x: 68, y: 132 },
  { x: 44, y: 162 },
  { x: 8, y: 174 },
  { x: 96, y: 154 },
  { x: 78, y: 192 },
  { x: 126, y: 182 },
  { x: 158, y: 204 },
  { x: 34, y: 204 },
  { x: 112, y: 126 },
  // Top-right cluster (12..23)
  { x: 178, y: 6 },
  { x: 214, y: 26 },
  { x: 248, y: 8 },
  { x: 234, y: 58 },
  { x: 274, y: 42 },
  { x: 306, y: 14 },
  { x: 268, y: 86 },
  { x: 308, y: 72 },
  { x: 336, y: 44 },
  { x: 298, y: 112 },
  { x: 334, y: 102 },
  { x: 326, y: 148 },
];

const VERTEX_EDGES: readonly [number, number][] = [
  [0, 1], [0, 2], [1, 2], [1, 3], [2, 3], [2, 4], [2, 5],
  [3, 4], [3, 6], [3, 11], [4, 5], [4, 6], [4, 7], [4, 10],
  [5, 10], [6, 7], [6, 8], [6, 11], [7, 8], [7, 10], [8, 9],
  [12, 13], [12, 14], [13, 14], [13, 15], [14, 15], [14, 16],
  [14, 17], [15, 16], [15, 18], [16, 17], [16, 18], [16, 19],
  [17, 19], [17, 20], [18, 19], [18, 21], [19, 20], [19, 21],
  [19, 22], [20, 22], [21, 22], [21, 23], [22, 23],
];

const VERTEX_EDGES_PATH = VERTEX_EDGES.map(
  ([a, b]) => `M${VERTEX_POINTS[a].x} ${VERTEX_POINTS[a].y} L${VERTEX_POINTS[b].x} ${VERTEX_POINTS[b].y}`,
).join(' ');

// Carbon: Diagonal woven carbon-fiber twill texture.
const CARBON_LIGHT_PATH = Array.from({ length: 76 }, (_, i) => {
  const x = -210 + i * 7.5;
  return `M${x} 208 L${x + 208} 0`;
}).join(' ');

const CARBON_DARK_PATH = Array.from({ length: 76 }, (_, i) => {
  const x = -206.25 + i * 7.5;
  return `M${x} 208 L${x + 208} 0`;
}).join(' ');

// Ripple: Concentric water-ripple rings expanding from bottom-right.
const RIPPLE_RINGS = [22, 38, 56, 76, 98, 122, 148, 178, 212, 248];
const RIPPLE_ARCS = [
  'M274 148 A38 38 0 0 1 324 144',
  'M246 150 A58 58 0 0 1 304 120',
  'M224 156 A80 80 0 0 1 286 98',
  'M202 164 A104 104 0 0 1 268 78',
  'M248 204 A52 52 0 0 1 260 134',
];

// Chevron: Fine vertical herringbone / chevron weave across the full card.
const CHEVRON_PRIMARY_PATH = Array.from({ length: 15 }, (_, col) => {
  const x = col * 24 - 6;
  return Array.from({ length: 28 }, (_, row) => {
    const y = row * 8 + (col % 2 === 0 ? 4 : 8);
    return `M${x} ${y} L${x + 12} ${y - 6} L${x + 24} ${y}`;
  }).join(' ');
}).join(' ');

const CHEVRON_SEAM_PATH = Array.from({ length: 15 }, (_, col) => `M${col * 24 + 6} 0 V208`).join(' ');

// Lattice: Intersecting diagonal triple-line diamond grid.
const LATTICE_PRIMARY_PATH = [
  ...Array.from({ length: 11 }, (_, i) => {
    const x = -204 + i * 68;
    return `M${x} 208 L${x + 208} 0`;
  }),
  ...Array.from({ length: 11 }, (_, i) => {
    const x = -204 + i * 68;
    return `M${x} 0 L${x + 208} 208`;
  }),
].join(' ');

const LATTICE_SECONDARY_PATH = [
  ...Array.from({ length: 11 }, (_, i) => {
    const x = -204 + i * 68;
    return `M${x - 6} 208 L${x + 202} 0 M${x + 6} 208 L${x + 214} 0`;
  }),
  ...Array.from({ length: 11 }, (_, i) => {
    const x = -204 + i * 68;
    return `M${x - 6} 0 L${x + 202} 208 M${x + 6} 0 L${x + 214} 208`;
  }),
].join(' ');

// Origami: 3D folded low-poly triangular facets with calibrated light/shadow shading.
const ORIGAMI_FACETS: readonly { points: string; shade: 'light' | 'dark' | 'accent'; opacity: number }[] = [
  { points: '0,0 112,0 64,74', shade: 'light', opacity: 0.08 },
  { points: '0,0 64,74 0,118', shade: 'dark', opacity: 0.14 },
  { points: '112,0 198,0 144,64', shade: 'dark', opacity: 0.18 },
  { points: '112,0 144,64 64,74', shade: 'light', opacity: 0.05 },
  { points: '198,0 288,0 248,78', shade: 'light', opacity: 0.10 },
  { points: '198,0 248,78 144,64', shade: 'accent', opacity: 0.12 },
  { points: '288,0 340,0 340,94 248,78', shade: 'dark', opacity: 0.22 },
  { points: '0,118 64,74 102,146', shade: 'light', opacity: 0.09 },
  { points: '0,118 102,146 0,208', shade: 'dark', opacity: 0.10 },
  { points: '64,74 144,64 102,146', shade: 'dark', opacity: 0.24 },
  { points: '144,64 248,78 186,136', shade: 'dark', opacity: 0.16 },
  { points: '144,64 186,136 102,146', shade: 'light', opacity: 0.07 },
  { points: '248,78 340,94 278,154', shade: 'light', opacity: 0.08 },
  { points: '248,78 278,154 186,136', shade: 'dark', opacity: 0.26 },
  { points: '340,94 340,208 278,154', shade: 'dark', opacity: 0.14 },
  { points: '0,208 102,146 138,208', shade: 'light', opacity: 0.06 },
  { points: '102,146 186,136 138,208', shade: 'dark', opacity: 0.20 },
  { points: '186,136 278,154 232,208', shade: 'light', opacity: 0.09 },
  { points: '186,136 232,208 138,208', shade: 'accent', opacity: 0.10 },
  { points: '278,154 340,208 232,208', shade: 'dark', opacity: 0.24 },
];

// Meridian: Orthographically projected 3D wireframe globe tilted toward the top-right.
const MERIDIAN_CX = 264;
const MERIDIAN_CY = 132;
const MERIDIAN_R = 148;

function projectMeridianPoint(latDeg: number, lonDeg: number): { x: number; y: number; visible: boolean } {
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const tiltX = (46 * Math.PI) / 180;
  const rollZ = (22 * Math.PI) / 180;

  const x0 = Math.cos(lat) * Math.sin(lon);
  const y0 = -Math.sin(lat);
  const z0 = Math.cos(lat) * Math.cos(lon);

  const y1 = y0 * Math.cos(tiltX) + z0 * Math.sin(tiltX);
  const z1 = -y0 * Math.sin(tiltX) + z0 * Math.cos(tiltX);

  const x2 = x0 * Math.cos(rollZ) - y1 * Math.sin(rollZ);
  const y2 = x0 * Math.sin(rollZ) + y1 * Math.cos(rollZ);

  return {
    x: MERIDIAN_CX + MERIDIAN_R * x2,
    y: MERIDIAN_CY + MERIDIAN_R * y2,
    visible: z1 >= -0.015,
  };
}

function buildProjectedPolyline(points: readonly { x: number; y: number; visible: boolean }[]): string {
  const segments: string[] = [];
  let penDown = false;
  for (const pt of points) {
    if (pt.visible) {
      segments.push(`${penDown ? 'L' : 'M'}${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`);
      penDown = true;
    } else {
      penDown = false;
    }
  }
  return segments.join(' ');
}

const MERIDIAN_LONGITUDE_PATH = Array.from({ length: 12 }, (_, idx) => {
  const lon = idx * 30;
  const pts = Array.from({ length: 49 }, (_, step) => projectMeridianPoint(-84 + step * 3.6, lon));
  return buildProjectedPolyline(pts);
}).join(' ');

const MERIDIAN_LATITUDE_PATH = [-42, -18, 6, 30, 54, 74]
  .map((lat) => {
    const pts = Array.from({ length: 73 }, (_, step) => projectMeridianPoint(lat, step * 5));
    return buildProjectedPolyline(pts);
  })
  .join(' ');

// Helix: Flowing twisted ribbon of harmonic cubic Bezier strands sweeping diagonally.
const HELIX_STRANDS = Array.from({ length: 15 }, (_, i) => {
  const t = i / 14;
  const x0 = 26 + t * 144;
  const y0 = 196 + t * 18;
  const c1x = 126 + Math.sin(t * Math.PI) * 28 + t * 24;
  const c1y = 160 - t * 66;
  const c2x = 204 + t * 76;
  const c2y = 148 - t * 58 + Math.cos(t * Math.PI) * 18;
  const x3 = 346 - t * 124;
  const y3 = 66 - t * 74;
  return `M${x0.toFixed(1)} ${y0.toFixed(1)} C${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${x3.toFixed(1)} ${y3.toFixed(1)}`;
});
const HELIX_PRIMARY_PATH = HELIX_STRANDS.filter((_, i) => i % 2 === 0).join(' ');
const HELIX_SECONDARY_PATH = HELIX_STRANDS.filter((_, i) => i % 2 === 1).join(' ');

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

        {pattern === 'circuit' ? (
          <>
            <Path
              d={CIRCUIT_PRIMARY_PATH}
              fill="none"
              stroke={strokeColor}
              strokeOpacity={0.2 * lineScale}
              strokeWidth={0.95}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <Path
              d={CIRCUIT_SECONDARY_PATH}
              fill="none"
              stroke={accentColor}
              strokeOpacity={0.14 * lineScale}
              strokeWidth={0.75}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {CIRCUIT_NODES.map((node, idx) => (
              <Circle
                key={idx}
                cx={node.x}
                cy={node.y}
                r={node.accent ? 2.4 : 1.9}
                fill={node.accent ? accentColor : 'none'}
                fillOpacity={node.accent ? 0.34 * lineScale : 0}
                stroke={node.accent ? accentColor : strokeColor}
                strokeOpacity={0.28 * lineScale}
                strokeWidth={0.85}
              />
            ))}
          </>
        ) : null}

        {pattern === 'orbit' ? (
          <>
            {ORBIT_RINGS.map((ring, idx) => (
              <Path
                key={idx}
                d={ring.d}
                fill="none"
                stroke={ring.accent ? accentColor : strokeColor}
                strokeOpacity={ring.opacity * lineScale}
                strokeWidth={ring.width}
              />
            ))}
            {ORBIT_SATELLITES.map((sat, idx) => (
              <Circle
                key={idx}
                cx={sat.x}
                cy={sat.y}
                r={sat.r}
                fill={sat.accent ? accentColor : strokeColor}
                fillOpacity={(sat.accent ? 0.44 : 0.3) * lineScale}
              />
            ))}
          </>
        ) : null}

        {pattern === 'strata' ? (
          <>
            <Path
              d={STRATA_PRIMARY_PATH}
              fill="none"
              stroke={strokeColor}
              strokeOpacity={0.17 * lineScale}
              strokeWidth={0.85}
            />
            <Path
              d={STRATA_SECONDARY_PATH}
              fill="none"
              stroke={accentColor}
              strokeOpacity={0.12 * lineScale}
              strokeWidth={0.7}
            />
          </>
        ) : null}

        {pattern === 'vertex' ? (
          <>
            <Polygon
              points="18,124 68,132 44,162"
              fill={accentColor}
              fillOpacity={0.08 * lineScale}
            />
            <Polygon
              points="234,58 274,42 268,86"
              fill={accentColor}
              fillOpacity={0.08 * lineScale}
            />
            <Path
              d={VERTEX_EDGES_PATH}
              fill="none"
              stroke={strokeColor}
              strokeOpacity={0.18 * lineScale}
              strokeWidth={0.7}
            />
            {VERTEX_POINTS.map((pt, idx) => (
              <Circle
                key={idx}
                cx={pt.x}
                cy={pt.y}
                r={idx % 3 === 0 ? 2.1 : 1.45}
                fill={idx % 3 === 0 ? accentColor : strokeColor}
                fillOpacity={(idx % 3 === 0 ? 0.4 : 0.28) * lineScale}
              />
            ))}
          </>
        ) : null}

        {pattern === 'carbon' ? (
          <>
            <Path
              d={CARBON_LIGHT_PATH}
              fill="none"
              stroke={strokeColor}
              strokeOpacity={(palette.isLight ? 0.08 : 0.13) * lineScale}
              strokeWidth={2.2}
              strokeDasharray="5 3"
            />
            <Path
              d={CARBON_DARK_PATH}
              fill="none"
              stroke="#000000"
              strokeOpacity={palette.isLight ? 0.07 : 0.28}
              strokeWidth={2.2}
              strokeDasharray="5 3"
            />
            <Path
              d={CARBON_LIGHT_PATH}
              fill="none"
              stroke={strokeColor}
              strokeOpacity={0.055 * lineScale}
              strokeWidth={0.6}
            />
          </>
        ) : null}

        {pattern === 'ripple' ? (
          <>
            {RIPPLE_RINGS.map((r, idx) => (
              <Circle
                key={r}
                cx={298}
                cy={180}
                r={r}
                fill="none"
                stroke={idx % 2 === 0 ? accentColor : strokeColor}
                strokeOpacity={Math.max(0.06, 0.24 - idx * 0.018) * lineScale}
                strokeWidth={idx < 3 ? 1.15 : 0.75}
              />
            ))}
            {RIPPLE_ARCS.map((d, idx) => (
              <Path
                key={idx}
                d={d}
                fill="none"
                stroke={idx % 2 === 0 ? strokeColor : accentColor}
                strokeOpacity={Math.max(0.14, 0.34 - idx * 0.04) * lineScale}
                strokeWidth={idx < 2 ? 2.1 : 1.5}
                strokeLinecap="round"
              />
            ))}
          </>
        ) : null}

        {pattern === 'chevron' ? (
          <>
            <Path
              d={CHEVRON_PRIMARY_PATH}
              fill="none"
              stroke={strokeColor}
              strokeOpacity={0.14 * lineScale}
              strokeWidth={0.7}
              strokeLinejoin="round"
            />
            <Path
              d={CHEVRON_SEAM_PATH}
              fill="none"
              stroke={accentColor}
              strokeOpacity={0.07 * lineScale}
              strokeWidth={0.55}
            />
          </>
        ) : null}

        {pattern === 'nebula' ? (
          <>
            <Defs>
              <SvgLinearGradient id={`nebA-${uid}`} x1="0" y1="1" x2="1" y2="0">
                <Stop offset="0" stopColor={strokeColor} stopOpacity={0} />
                <Stop offset="0.35" stopColor={strokeColor} stopOpacity={palette.isLight ? 0.16 : 0.24} />
                <Stop offset="0.68" stopColor={accentColor} stopOpacity={palette.isLight ? 0.18 : 0.26} />
                <Stop offset="1" stopColor={accentColor} stopOpacity={0} />
              </SvgLinearGradient>
              <SvgLinearGradient id={`nebB-${uid}`} x1="0" y1="0.8" x2="1" y2="0.2">
                <Stop offset="0" stopColor={accentColor} stopOpacity={0} />
                <Stop offset="0.48" stopColor={strokeColor} stopOpacity={palette.isLight ? 0.12 : 0.18} />
                <Stop offset="1" stopColor={strokeColor} stopOpacity={0} />
              </SvgLinearGradient>
              <RadialGradient id={`nebGlow-${uid}`} cx="54%" cy="56%" r="48%">
                <Stop offset="0" stopColor={strokeColor} stopOpacity={palette.isLight ? 0.14 : 0.2} />
                <Stop offset="0.6" stopColor={accentColor} stopOpacity={palette.isLight ? 0.05 : 0.08} />
                <Stop offset="1" stopColor={accentColor} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect width={340} height={208} fill={`url(#nebGlow-${uid})`} />
            <Path
              d="M-12 194 C64 118 118 152 192 98 C246 58 292 72 352 18 L352 68 C294 114 252 108 198 144 C132 188 76 164 -12 216 Z"
              fill={`url(#nebA-${uid})`}
            />
            <Path
              d="M-10 132 C58 76 124 94 188 52 C242 16 286 22 350 -8 L350 28 C288 64 238 66 176 102 C112 138 62 122 -10 164 Z"
              fill={`url(#nebB-${uid})`}
            />
            <Path
              d="M28 214 C108 164 168 182 238 134 C284 102 316 106 352 74 L352 118 C312 152 276 156 224 184 C164 216 106 206 28 220 Z"
              fill={`url(#nebB-${uid})`}
            />
            <Path
              d="M-8 184 C68 116 122 146 194 94 C248 56 294 70 348 22"
              fill="none"
              stroke={strokeColor}
              strokeOpacity={0.22 * lineScale}
              strokeWidth={1.05}
            />
            <Path
              d="M36 212 C116 160 174 176 244 128 C288 98 318 102 350 74"
              fill="none"
              stroke={accentColor}
              strokeOpacity={0.18 * lineScale}
              strokeWidth={0.85}
            />
          </>
        ) : null}

        {pattern === 'lattice' ? (
          <>
            <Path
              d={LATTICE_PRIMARY_PATH}
              fill="none"
              stroke={accentColor}
              strokeOpacity={0.2 * lineScale}
              strokeWidth={0.85}
            />
            <Path
              d={LATTICE_SECONDARY_PATH}
              fill="none"
              stroke={strokeColor}
              strokeOpacity={0.12 * lineScale}
              strokeWidth={0.65}
            />
          </>
        ) : null}

        {pattern === 'origami' ? (
          <>
            {ORIGAMI_FACETS.map((facet, idx) => (
              <Polygon
                key={idx}
                points={facet.points}
                fill={
                  facet.shade === 'dark'
                    ? '#000000'
                    : facet.shade === 'accent'
                      ? accentColor
                      : strokeColor
                }
                fillOpacity={
                  facet.shade === 'dark'
                    ? palette.isLight
                      ? facet.opacity * 0.42
                      : facet.opacity
                    : facet.opacity * lineScale
                }
                stroke={strokeColor}
                strokeOpacity={0.11 * lineScale}
                strokeWidth={0.65}
              />
            ))}
          </>
        ) : null}

        {pattern === 'meridian' ? (
          <>
            <Circle
              cx={MERIDIAN_CX}
              cy={MERIDIAN_CY}
              r={MERIDIAN_R}
              fill="none"
              stroke={strokeColor}
              strokeOpacity={0.2 * lineScale}
              strokeWidth={0.9}
            />
            <Path
              d={MERIDIAN_LONGITUDE_PATH}
              fill="none"
              stroke={strokeColor}
              strokeOpacity={0.16 * lineScale}
              strokeWidth={0.75}
            />
            <Path
              d={MERIDIAN_LATITUDE_PATH}
              fill="none"
              stroke={accentColor}
              strokeOpacity={0.18 * lineScale}
              strokeWidth={0.8}
            />
          </>
        ) : null}

        {pattern === 'helix' ? (
          <>
            <Path
              d={HELIX_PRIMARY_PATH}
              fill="none"
              stroke={strokeColor}
              strokeOpacity={0.2 * lineScale}
              strokeWidth={0.8}
            />
            <Path
              d={HELIX_SECONDARY_PATH}
              fill="none"
              stroke={accentColor}
              strokeOpacity={0.15 * lineScale}
              strokeWidth={0.7}
            />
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
    shadowColor: isDark ? '#000000' : 'rgba(15, 23, 42, 0.30)',
    shadowOffset: { width: 0, height: compact ? 6 : 12 },
    shadowOpacity: isDark ? (compact ? 0.48 : 0.68) : compact ? 0.18 : 0.25,
    shadowRadius: compact ? 10 : 18,
    elevation: isDark ? (compact ? 6 : 14) : compact ? 3.5 : 8,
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
  Titanium: { chassisBg: '#363C47', borderBottom: '#1B1F26' },
  Porcelain: { chassisBg: '#B8BFC9', borderBottom: '#8F98A6' },
  Platinum: { chassisBg: '#8792A2', borderBottom: '#636D7C' },
  Champagne: { chassisBg: '#9A7F4F', borderBottom: '#715B34' },
  'Rose Gold': { chassisBg: '#9B6B59', borderBottom: '#6E483B' },
  Midnight: { chassisBg: '#0C162E', borderBottom: '#050A17' },
  Jade: { chassisBg: '#0B3A2C', borderBottom: '#051F17' },
  Forest: { chassisBg: '#0C261E', borderBottom: '#05140F' },
  Sage: { chassisBg: '#23362F', borderBottom: '#121E1A' },
  Ocean: { chassisBg: '#083842', borderBottom: '#041E24' },
  Sapphire: { chassisBg: '#0C3554', borderBottom: '#061C2E' },
  Slate: { chassisBg: '#16263D', borderBottom: '#0B1422' },
  Royal: { chassisBg: '#102460', borderBottom: '#081338' },
  Amethyst: { chassisBg: '#2C125E', borderBottom: '#170836' },
  Indigo: { chassisBg: '#1B1657', borderBottom: '#0D0A30' },
  Plum: { chassisBg: '#2B0D23', borderBottom: '#160512' },
  Crimson: { chassisBg: '#470B1C', borderBottom: '#29050F' },
  Cerise: { chassisBg: '#5A0729', borderBottom: '#360318' },
  Rose: { chassisBg: '#4E2030', borderBottom: '#2E111B' },
  Bronze: { chassisBg: '#3D2314', borderBottom: '#221209' },
  Copper: { chassisBg: '#571F0A', borderBottom: '#331104' },
  Amber: { chassisBg: '#5A360A', borderBottom: '#301C04' },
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
  hideCreditBar?: boolean;
  investmentMode?: InvestmentAccountMode | null;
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
  hideCreditBar = false,
  investmentMode: investmentModeProp,
  style,
}: WalletCardProps) {
  const { colors, isDark, reducedMotion } = useTheme();
  const manualInvestmentAccountId = useInvestmentStore((s) => s.preferences.manualAccountId);
  const automatedInvestmentAccountId = useInvestmentStore((s) => s.preferences.automatedAccountId);
  const pressProgress = useSharedValue(0);
  const chipGradId = `chip-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const resolvedInvestmentMode: InvestmentAccountMode | null =
    account.type !== 'investment'
      ? null
      : investmentModeProp !== undefined
        ? investmentModeProp
        : account.id === manualInvestmentAccountId
          ? 'manual'
          : account.id === automatedInvestmentAccountId
            ? 'automated'
            : null;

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
  const accessibleTypeLabel =
    resolvedInvestmentMode === 'manual'
      ? 'Manual Investment'
      : resolvedInvestmentMode === 'automated'
        ? 'Automated Investment'
        : ACCOUNT_TYPE_LABELS[account.type];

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
                backgroundColor: utilizationPct >= 80 ? colors.expense : utilizationPct >= 50 ? '#E8AD38' : '#34C796',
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
        <View style={styles.topLeft}>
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
          {resolvedInvestmentMode ? (
            <Text style={[styles.investmentModeLabel, { color: palette.text }]} numberOfLines={1}>
              {resolvedInvestmentMode === 'automated' ? 'Automated' : 'Manual'}
            </Text>
          ) : null}
        </View>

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
            borderWidth: isDark ? 1 : 0,
            borderTopColor: surface3D.outerBorderTop,
            borderLeftColor: surface3D.outerBorderSide,
            borderRightColor: surface3D.outerBorderSide,
            borderBottomColor: surface3D.outerBorderBottom,
            paddingBottom: 0,
          },
        ]}
      >
        <View
          style={[
            styles.cardFrame,
            {
              borderRadius: isDark ? cardRadius - 1 : cardRadius,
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
                borderRadius: isDark ? cardRadius - 1 : cardRadius,
                borderTopColor: surface3D.bevelTop,
                borderLeftColor: surface3D.bevelSide,
                borderRightColor: surface3D.bevelSide,
                borderBottomColor: surface3D.bevelBottom,
              },
            ]}
          />
        </View>
      </View>
      {!artworkOnly && !hideCreditBar && creditDetails}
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
        accessibilityLabel={`${account.name}, ${issuer ? WALLET_CARD_ISSUERS[issuer].label + ', ' : ''}${accessibleTypeLabel} account`}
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
    paddingBottom: 0,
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
  topLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  investmentModeLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.2,
    flexShrink: 1,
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
