/**
 * Exact web port of `WalletCardPatternLayer` from `src/components/ui/WalletCard.tsx`
 * and `WALLET_CARD_PALETTES` / `WALLET_CARD_PATTERNS` from `src/theme/cardStyles.ts`.
 */
import React, { useId } from 'react';

export type AppCardColor =
  | 'obsidian'
  | 'graphite'
  | 'titanium'
  | 'porcelain'
  | 'silver'
  | 'champagne'
  | 'rosegold'
  | 'navy'
  | 'sapphire'
  | 'forest'
  | 'sage'
  | 'jade'
  | 'ocean'
  | 'slate'
  | 'royal'
  | 'amethyst'
  | 'crimson'
  | 'cerise'
  | 'rose'
  | 'bronze'
  | 'sunset'
  | 'plum'
  | 'indigo'
  | 'amber';

export type AppCardPattern =
  | 'guilloche'
  | 'contour'
  | 'geometric'
  | 'mesh'
  | 'monolith'
  | 'grid'
  | 'ribbon'
  | 'emblem'
  | 'circuit'
  | 'orbit'
  | 'strata'
  | 'vertex'
  | 'carbon'
  | 'ripple'
  | 'chevron'
  | 'nebula'
  | 'lattice'
  | 'origami'
  | 'meridian'
  | 'helix';

export type WalletChipTone = 'gold' | 'silver' | 'dark';

export interface AppWalletCardPalette {
  label: string;
  bg: readonly [string, string, string];
  text: string;
  muted: string;
  border: string;
  accent: string;
  isLight: boolean;
  chipTone: WalletChipTone;
  defaultPattern: AppCardPattern;
}

export const APP_WALLET_CARD_PALETTES: Record<AppCardColor, AppWalletCardPalette> = {
  obsidian: {
    label: 'Obsidian',
    bg: ['#222228', '#121216', '#070709'],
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
    bg: ['#3A3B42', '#26272C', '#18181C'],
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
    bg: ['#6E7785', '#49505C', '#262B33'],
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
    bg: ['#FFFFFF', '#F7F8FA', '#EBEEF2'],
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
    bg: ['#ECEFF3', '#D5DBE3', '#BCC4D0'],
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
    bg: ['#F5EBD6', '#E5D3AF', '#CFB686'],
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
    bg: ['#EED0C2', '#D8AC9A', '#BA8874'],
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
    bg: ['#1A2E5A', '#0F1C3A', '#070E1F'],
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
    bg: ['#1D6FA5', '#11476E', '#08233A'],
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
    bg: ['#1B4D3E', '#103228', '#071914'],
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
    bg: ['#4E6E62', '#314940', '#192722'],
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
    bg: ['#198165', '#0F5240', '#07241B'],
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
    bg: ['#0E7C86', '#0A4E59', '#05232A'],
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
    bg: ['#395D87', '#1E3452', '#0D1726'],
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
    bg: ['#2554C7', '#173485', '#0A1740'],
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
    bg: ['#6932C7', '#3F1B82', '#1B0A3B'],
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
    bg: ['#9B1C3D', '#611027', '#2B0611'],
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
    bg: ['#D20C3E', '#A90A39', '#690A32'],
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
    bg: ['#A6546C', '#6D3044', '#33121E'],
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
    bg: ['#925B38', '#58341E', '#24140B'],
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
    bg: ['#C85322', '#7E2E10', '#361105'],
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
    bg: ['#5C224A', '#3B1330', '#1C0717'],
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
    bg: ['#3730A3', '#231D6E', '#110D3B'],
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
    bg: ['#B4741E', '#74460E', '#331D04'],
    text: '#FFFBEB',
    muted: 'rgba(255,251,235,0.70)',
    border: 'rgba(252,211,77,0.28)',
    accent: '#FCD34D',
    isLight: false,
    chipTone: 'gold',
    defaultPattern: 'origami',
  },
};

export const APP_FINISH_GROUPS: readonly { title: string; colors: readonly AppCardColor[] }[] = [
  {
    title: 'Metals & Neutrals',
    colors: ['obsidian', 'graphite', 'titanium', 'silver', 'porcelain', 'champagne', 'rosegold', 'bronze'],
  },
  {
    title: 'Banking Classics',
    colors: ['navy', 'slate', 'royal', 'sapphire', 'ocean', 'jade', 'forest', 'sage'],
  },
  {
    title: 'Executive',
    colors: ['crimson', 'cerise', 'rose', 'plum', 'amethyst', 'indigo', 'sunset', 'amber'],
  },
];

export const APP_WALLET_CARD_PATTERNS: readonly { pattern: AppCardPattern; label: string }[] = [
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
];

export const APP_CHIP_STYLES: Record<
  WalletChipTone,
  { fillStart: string; fillEnd: string; stroke: string }
> = {
  gold: { fillStart: '#F2DCAA', fillEnd: '#C99E52', stroke: '#7D5C21' },
  silver: { fillStart: '#F3F5F8', fillEnd: '#B8C1CE', stroke: '#5C6675' },
  dark: { fillStart: '#3F414A', fillEnd: '#1E1F24', stroke: '#71717A' },
};

/* ---------------- Exact Precomputed Paths from WalletCard.tsx ---------------- */
const GUILLOCHE_PATH = Array.from({ length: 30 }, (_, i) =>
  `M${124 + i * 7} 240 C410 120 ${42 + i * 8} 96 388 ${-70 + i * 6}`,
).join(' ');

const CONTOUR_RADII = [36, 62, 90, 120, 152, 186, 224, 266];

const BRUSHED_LINES_PATH = Array.from({ length: 24 }, (_, i) => `M0 ${6 + i * 9} H340`).join(' ');

const LEDGER_GRID_PATH = [
  ...Array.from({ length: 12 }, (_, i) => `M${120 + i * 20} 0 V208`),
  ...Array.from({ length: 10 }, (_, i) => `M120 ${16 + i * 20} H340`),
].join(' ');

const LEDGER_DOTS: readonly { x: number; y: number }[] = [
  { x: 160, y: 36 }, { x: 200, y: 36 }, { x: 240, y: 36 }, { x: 280, y: 36 }, { x: 320, y: 36 },
  { x: 180, y: 76 }, { x: 220, y: 76 }, { x: 260, y: 76 }, { x: 300, y: 76 },
  { x: 200, y: 116 }, { x: 240, y: 116 }, { x: 280, y: 116 }, { x: 320, y: 116 },
  { x: 240, y: 156 }, { x: 280, y: 156 },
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
  { x: 80, y: 40, accent: true }, { x: 74, y: 76 }, { x: 84, y: 144, accent: true },
  { x: 108, y: 156 }, { x: 96, y: 200 }, { x: 44, y: 174 }, { x: 134, y: 36 },
  { x: 160, y: 36 }, { x: 174, y: 30 }, { x: 194, y: 38, accent: true },
  { x: 246, y: 38, accent: true }, { x: 244, y: 74 }, { x: 254, y: 134, accent: true },
  { x: 238, y: 162 }, { x: 252, y: 192 }, { x: 154, y: 168 }, { x: 170, y: 176 },
  { x: 232, y: 166, accent: true },
];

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

function pointOnRotatedEllipse(cx: number, cy: number, rx: number, ry: number, deg: number, thetaDeg: number) {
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
].map((ring) => ({ ...ring, d: buildRotatedEllipsePath(ring.cx, ring.cy, ring.rx, ring.ry, ring.deg) }));

const ORBIT_SATELLITES: readonly { x: number; y: number; r: number; accent?: boolean }[] = [
  { ...pointOnRotatedEllipse(162, 126, 140, 122, -12, 178), r: 3.8, accent: true },
  { ...pointOnRotatedEllipse(196, 118, 142, 108, -18, 148), r: 2.6 },
  { ...pointOnRotatedEllipse(244, 100, 148, 68, -24, 198), r: 2.8, accent: true },
  { ...pointOnRotatedEllipse(248, 102, 118, 50, -24, 118), r: 2.3 },
  { ...pointOnRotatedEllipse(252, 104, 88, 34, -24, 240), r: 2.1, accent: true },
  { ...pointOnRotatedEllipse(256, 106, 56, 20, -24, 340), r: 1.8 },
];

const STRATA_WAVES = Array.from({ length: 15 }, (_, i) => {
  const baseY = 12 + i * 13.5;
  const amp1 = 10 + Math.sin(i * 0.55) * 6;
  const amp2 = 11 + Math.cos(i * 0.45) * 6;
  const shift = (i % 4) * 8;
  return `M-8 ${(baseY + amp1 * 0.3).toFixed(1)} C${74 + shift} ${(baseY - amp1).toFixed(1)} ${132 + shift} ${(baseY + amp2).toFixed(1)} 192 ${(baseY - amp1 * 0.4).toFixed(1)} C246 ${(baseY - amp2).toFixed(1)} 296 ${(baseY + amp1 * 0.85).toFixed(1)} 348 ${(baseY - amp2 * 0.35).toFixed(1)}`;
});
const STRATA_PRIMARY_PATH = STRATA_WAVES.filter((_, i) => i % 2 === 0).join(' ');
const STRATA_SECONDARY_PATH = STRATA_WAVES.filter((_, i) => i % 2 === 1).join(' ');

const VERTEX_POINTS: readonly { x: number; y: number }[] = [
  { x: 6, y: 74 }, { x: 42, y: 98 }, { x: 18, y: 124 }, { x: 68, y: 132 },
  { x: 44, y: 162 }, { x: 8, y: 174 }, { x: 96, y: 154 }, { x: 78, y: 192 },
  { x: 126, y: 182 }, { x: 158, y: 204 }, { x: 34, y: 204 }, { x: 112, y: 126 },
  { x: 178, y: 6 }, { x: 214, y: 26 }, { x: 248, y: 8 }, { x: 234, y: 58 },
  { x: 274, y: 42 }, { x: 306, y: 14 }, { x: 268, y: 86 }, { x: 308, y: 72 },
  { x: 336, y: 44 }, { x: 298, y: 112 }, { x: 334, y: 102 }, { x: 326, y: 148 },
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

const CARBON_LIGHT_PATH = Array.from({ length: 76 }, (_, i) => {
  const x = -210 + i * 7.5;
  return `M${x} 208 L${x + 208} 0`;
}).join(' ');

const CARBON_DARK_PATH = Array.from({ length: 76 }, (_, i) => {
  const x = -206.25 + i * 7.5;
  return `M${x} 208 L${x + 208} 0`;
}).join(' ');

const RIPPLE_RINGS = [22, 38, 56, 76, 98, 122, 148, 178, 212, 248];
const RIPPLE_ARCS = [
  'M274 148 A38 38 0 0 1 324 144',
  'M246 150 A58 58 0 0 1 304 120',
  'M224 156 A80 80 0 0 1 286 98',
  'M202 164 A104 104 0 0 1 268 78',
  'M248 204 A52 52 0 0 1 260 134',
];

const CHEVRON_PRIMARY_PATH = Array.from({ length: 15 }, (_, col) => {
  const x = col * 24 - 6;
  return Array.from({ length: 28 }, (_, row) => {
    const y = row * 8 + (col % 2 === 0 ? 4 : 8);
    return `M${x} ${y} L${x + 12} ${y - 6} L${x + 24} ${y}`;
  }).join(' ');
}).join(' ');

const CHEVRON_SEAM_PATH = Array.from({ length: 15 }, (_, col) => `M${col * 24 + 6} 0 V208`).join(' ');

const LATTICE_PRIMARY_PATH = [
  ...Array.from({ length: 11 }, (_, i) => `M${-204 + i * 68} 208 L${-204 + i * 68 + 208} 0`),
  ...Array.from({ length: 11 }, (_, i) => `M${-204 + i * 68} 0 L${-204 + i * 68 + 208} 208`),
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

const ORIGAMI_FACETS: readonly { points: string; shade: 'light' | 'dark' | 'accent'; opacity: number }[] = [
  { points: '0,0 112,0 64,74', shade: 'light', opacity: 0.08 },
  { points: '0,0 64,74 0,118', shade: 'dark', opacity: 0.14 },
  { points: '112,0 198,0 144,64', shade: 'dark', opacity: 0.18 },
  { points: '112,0 144,64 64,74', shade: 'light', opacity: 0.05 },
  { points: '198,0 288,0 248,78', shade: 'light', opacity: 0.1 },
  { points: '198,0 248,78 144,64', shade: 'accent', opacity: 0.12 },
  { points: '288,0 340,0 340,94 248,78', shade: 'dark', opacity: 0.22 },
  { points: '0,118 64,74 102,146', shade: 'light', opacity: 0.09 },
  { points: '0,118 102,146 0,208', shade: 'dark', opacity: 0.1 },
  { points: '64,74 144,64 102,146', shade: 'dark', opacity: 0.24 },
  { points: '144,64 248,78 186,136', shade: 'dark', opacity: 0.16 },
  { points: '144,64 186,136 102,146', shade: 'light', opacity: 0.07 },
  { points: '248,78 340,94 278,154', shade: 'light', opacity: 0.08 },
  { points: '248,78 278,154 186,136', shade: 'dark', opacity: 0.26 },
  { points: '340,94 340,208 278,154', shade: 'dark', opacity: 0.14 },
  { points: '0,208 102,146 138,208', shade: 'light', opacity: 0.06 },
  { points: '102,146 186,136 138,208', shade: 'dark', opacity: 0.2 },
  { points: '186,136 278,154 232,208', shade: 'light', opacity: 0.09 },
  { points: '186,136 232,208 138,208', shade: 'accent', opacity: 0.1 },
  { points: '278,154 340,208 232,208', shade: 'dark', opacity: 0.24 },
];

const MERIDIAN_CX = 264;
const MERIDIAN_CY = 132;
const MERIDIAN_R = 148;

function projectMeridianPoint(latDeg: number, lonDeg: number) {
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
  return { x: MERIDIAN_CX + MERIDIAN_R * x2, y: MERIDIAN_CY + MERIDIAN_R * y2, visible: z1 >= -0.015 };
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

const MERIDIAN_LONGITUDE_PATH = Array.from({ length: 12 }, (_, idx) =>
  buildProjectedPolyline(Array.from({ length: 49 }, (_, step) => projectMeridianPoint(-84 + step * 3.6, idx * 30))),
).join(' ');

const MERIDIAN_LATITUDE_PATH = [-42, -18, 6, 30, 54, 74]
  .map((lat) => buildProjectedPolyline(Array.from({ length: 73 }, (_, step) => projectMeridianPoint(lat, step * 5))))
  .join(' ');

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

export const AppWalletCardPatternLayer = React.memo(function AppWalletCardPatternLayer({
  pattern,
  palette,
}: {
  pattern: AppCardPattern;
  palette: AppWalletCardPalette;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const strokeColor = palette.text;
  const accentColor = palette.accent;
  const lineScale = palette.isLight ? 0.72 : 1;

  return (
    <svg
      width="100%"
      height="100%"
      viewBox="0 0 340 208"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 w-full h-full"
    >
      {pattern === 'guilloche' && (
        <path d={GUILLOCHE_PATH} fill="none" stroke={strokeColor} strokeOpacity={0.16 * lineScale} strokeWidth={0.75} />
      )}

      {pattern === 'contour' && (
        <>
          {CONTOUR_RADII.map((r, idx) => (
            <circle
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
          <circle cx={36} cy={212} r={96} fill="none" stroke={strokeColor} strokeOpacity={0.09 * lineScale} strokeWidth={0.8} />
        </>
      )}

      {pattern === 'geometric' && (
        <>
          <defs>
            <linearGradient id={`geoA-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor={accentColor} stopOpacity={palette.isLight ? 0.14 : 0.22} />
              <stop offset="1" stopColor={accentColor} stopOpacity={0} />
            </linearGradient>
            <linearGradient id={`geoB-${uid}`} x1="1" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={strokeColor} stopOpacity={palette.isLight ? 0.08 : 0.14} />
              <stop offset="1" stopColor={strokeColor} stopOpacity={0} />
            </linearGradient>
          </defs>
          <polygon points="178,0 340,0 340,142 238,94" fill={`url(#geoA-${uid})`} />
          <polygon points="238,94 340,142 340,208 148,208" fill={`url(#geoB-${uid})`} />
          <polygon points="116,0 218,0 162,208 74,208" fill={strokeColor} fillOpacity={palette.isLight ? 0.035 : 0.045} />
          <line x1={178} y1={0} x2={238} y2={94} stroke={strokeColor} strokeOpacity={0.18 * lineScale} strokeWidth={0.8} />
          <line x1={238} y1={94} x2={340} y2={142} stroke={accentColor} strokeOpacity={0.22 * lineScale} strokeWidth={0.8} />
          <line x1={238} y1={94} x2={148} y2={208} stroke={strokeColor} strokeOpacity={0.13 * lineScale} strokeWidth={0.75} />
        </>
      )}

      {pattern === 'mesh' && (
        <>
          <defs>
            <radialGradient id={`meshA-${uid}`} cx="82%" cy="18%" r="58%">
              <stop offset="0" stopColor={accentColor} stopOpacity={palette.isLight ? 0.28 : 0.34} />
              <stop offset="0.55" stopColor={accentColor} stopOpacity={palette.isLight ? 0.08 : 0.11} />
              <stop offset="1" stopColor={accentColor} stopOpacity={0} />
            </radialGradient>
            <radialGradient id={`meshB-${uid}`} cx="18%" cy="88%" r="52%">
              <stop offset="0" stopColor={strokeColor} stopOpacity={palette.isLight ? 0.1 : 0.16} />
              <stop offset="1" stopColor={strokeColor} stopOpacity={0} />
            </radialGradient>
          </defs>
          <rect width={340} height={208} fill={`url(#meshA-${uid})`} />
          <rect width={340} height={208} fill={`url(#meshB-${uid})`} />
          <path d="M150 208 C210 142 268 124 340 72" fill="none" stroke={accentColor} strokeOpacity={0.22 * lineScale} strokeWidth={0.9} />
          <path d="M188 208 C236 156 286 142 340 104" fill="none" stroke={strokeColor} strokeOpacity={0.14 * lineScale} strokeWidth={0.75} />
        </>
      )}

      {pattern === 'monolith' && (
        <>
          <defs>
            <linearGradient id={`monoSheen-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#FFFFFF" stopOpacity={palette.isLight ? 0.42 : 0.14} />
              <stop offset="0.38" stopColor="#FFFFFF" stopOpacity={0} />
              <stop offset="0.72" stopColor="#FFFFFF" stopOpacity={palette.isLight ? 0.2 : 0.07} />
              <stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
            </linearGradient>
          </defs>
          <path d={BRUSHED_LINES_PATH} fill="none" stroke={strokeColor} strokeOpacity={palette.isLight ? 0.045 : 0.055} strokeWidth={0.7} />
          <polygon points="150,0 264,0 170,208 56,208" fill={`url(#monoSheen-${uid})`} />
          <line x1={22} y1={192} x2={318} y2={192} stroke={accentColor} strokeOpacity={0.22 * lineScale} strokeWidth={0.75} />
        </>
      )}

      {pattern === 'grid' && (
        <>
          <path d={LEDGER_GRID_PATH} fill="none" stroke={strokeColor} strokeOpacity={0.075 * lineScale} strokeWidth={0.65} />
          {LEDGER_DOTS.map((pt) => (
            <circle key={`${pt.x}-${pt.y}`} cx={pt.x} cy={pt.y} r={1.35} fill={accentColor} fillOpacity={0.28 * lineScale} />
          ))}
          <path d="M306 20 H322 V36 M322 172 V188 H306" fill="none" stroke={accentColor} strokeOpacity={0.32 * lineScale} strokeWidth={1.1} />
        </>
      )}

      {pattern === 'ribbon' && (
        <>
          <defs>
            <linearGradient id={`ribA-${uid}`} x1="0" y1="1" x2="1" y2="0">
              <stop offset="0" stopColor={accentColor} stopOpacity={0} />
              <stop offset="0.5" stopColor={accentColor} stopOpacity={palette.isLight ? 0.16 : 0.22} />
              <stop offset="1" stopColor={strokeColor} stopOpacity={palette.isLight ? 0.06 : 0.12} />
            </linearGradient>
          </defs>
          <path d="M84 208 C166 154 226 88 340 14 L340 76 C248 134 196 172 138 208 Z" fill={`url(#ribA-${uid})`} />
          <path d="M158 208 C222 164 274 126 340 88 L340 132 C284 162 246 184 206 208 Z" fill={strokeColor} fillOpacity={palette.isLight ? 0.05 : 0.08} />
          <path d="M84 208 C166 154 226 88 340 14" fill="none" stroke={accentColor} strokeOpacity={0.28 * lineScale} strokeWidth={0.9} />
          <path d="M138 208 C196 172 248 134 340 76" fill="none" stroke={strokeColor} strokeOpacity={0.16 * lineScale} strokeWidth={0.75} />
        </>
      )}

      {pattern === 'emblem' && (
        <>
          <circle cx={282} cy={112} r={74} fill="none" stroke={accentColor} strokeOpacity={0.18 * lineScale} strokeWidth={0.85} />
          <circle cx={282} cy={112} r={50} fill="none" stroke={strokeColor} strokeOpacity={0.14 * lineScale} strokeWidth={0.75} />
          <circle cx={282} cy={112} r={20} fill="none" stroke={accentColor} strokeOpacity={0.26 * lineScale} strokeWidth={0.9} />
          {EMBLEM_SPOKES.map((s, idx) => (
            <line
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
      )}

      {pattern === 'circuit' && (
        <>
          <path d={CIRCUIT_PRIMARY_PATH} fill="none" stroke={strokeColor} strokeOpacity={0.2 * lineScale} strokeWidth={0.95} strokeLinecap="round" strokeLinejoin="round" />
          <path d={CIRCUIT_SECONDARY_PATH} fill="none" stroke={accentColor} strokeOpacity={0.14 * lineScale} strokeWidth={0.75} strokeLinecap="round" strokeLinejoin="round" />
          {CIRCUIT_NODES.map((node, idx) => (
            <circle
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
      )}

      {pattern === 'orbit' && (
        <>
          {ORBIT_RINGS.map((ring, idx) => (
            <path key={idx} d={ring.d} fill="none" stroke={ring.accent ? accentColor : strokeColor} strokeOpacity={ring.opacity * lineScale} strokeWidth={ring.width} />
          ))}
          {ORBIT_SATELLITES.map((sat, idx) => (
            <circle key={idx} cx={sat.x} cy={sat.y} r={sat.r} fill={sat.accent ? accentColor : strokeColor} fillOpacity={(sat.accent ? 0.44 : 0.3) * lineScale} />
          ))}
        </>
      )}

      {pattern === 'strata' && (
        <>
          <path d={STRATA_PRIMARY_PATH} fill="none" stroke={strokeColor} strokeOpacity={0.17 * lineScale} strokeWidth={0.85} />
          <path d={STRATA_SECONDARY_PATH} fill="none" stroke={accentColor} strokeOpacity={0.12 * lineScale} strokeWidth={0.7} />
        </>
      )}

      {pattern === 'vertex' && (
        <>
          <polygon points="18,124 68,132 44,162" fill={accentColor} fillOpacity={0.08 * lineScale} />
          <polygon points="234,58 274,42 268,86" fill={accentColor} fillOpacity={0.08 * lineScale} />
          <path d={VERTEX_EDGES_PATH} fill="none" stroke={strokeColor} strokeOpacity={0.18 * lineScale} strokeWidth={0.7} />
          {VERTEX_POINTS.map((pt, idx) => (
            <circle key={idx} cx={pt.x} cy={pt.y} r={idx % 3 === 0 ? 2.1 : 1.45} fill={idx % 3 === 0 ? accentColor : strokeColor} fillOpacity={(idx % 3 === 0 ? 0.4 : 0.28) * lineScale} />
          ))}
        </>
      )}

      {pattern === 'carbon' && (
        <>
          <path d={CARBON_LIGHT_PATH} fill="none" stroke={strokeColor} strokeOpacity={(palette.isLight ? 0.08 : 0.13) * lineScale} strokeWidth={2.2} strokeDasharray="5 3" />
          <path d={CARBON_DARK_PATH} fill="none" stroke="#000000" strokeOpacity={palette.isLight ? 0.07 : 0.28} strokeWidth={2.2} strokeDasharray="5 3" />
          <path d={CARBON_LIGHT_PATH} fill="none" stroke={strokeColor} strokeOpacity={0.055 * lineScale} strokeWidth={0.6} />
        </>
      )}

      {pattern === 'ripple' && (
        <>
          {RIPPLE_RINGS.map((r, idx) => (
            <circle key={r} cx={298} cy={180} r={r} fill="none" stroke={idx % 2 === 0 ? accentColor : strokeColor} strokeOpacity={Math.max(0.06, 0.24 - idx * 0.018) * lineScale} strokeWidth={idx < 3 ? 1.15 : 0.75} />
          ))}
          {RIPPLE_ARCS.map((d, idx) => (
            <path key={idx} d={d} fill="none" stroke={idx % 2 === 0 ? strokeColor : accentColor} strokeOpacity={Math.max(0.14, 0.34 - idx * 0.04) * lineScale} strokeWidth={idx < 2 ? 2.1 : 1.5} strokeLinecap="round" />
          ))}
        </>
      )}

      {pattern === 'chevron' && (
        <>
          <path d={CHEVRON_PRIMARY_PATH} fill="none" stroke={strokeColor} strokeOpacity={0.14 * lineScale} strokeWidth={0.7} strokeLinejoin="round" />
          <path d={CHEVRON_SEAM_PATH} fill="none" stroke={accentColor} strokeOpacity={0.07 * lineScale} strokeWidth={0.55} />
        </>
      )}

      {pattern === 'nebula' && (
        <>
          <defs>
            <linearGradient id={`nebA-${uid}`} x1="0" y1="1" x2="1" y2="0">
              <stop offset="0" stopColor={strokeColor} stopOpacity={0} />
              <stop offset="0.35" stopColor={strokeColor} stopOpacity={palette.isLight ? 0.16 : 0.24} />
              <stop offset="0.68" stopColor={accentColor} stopOpacity={palette.isLight ? 0.18 : 0.26} />
              <stop offset="1" stopColor={accentColor} stopOpacity={0} />
            </linearGradient>
            <linearGradient id={`nebB-${uid}`} x1="0" y1="0.8" x2="1" y2="0.2">
              <stop offset="0" stopColor={accentColor} stopOpacity={0} />
              <stop offset="0.48" stopColor={strokeColor} stopOpacity={palette.isLight ? 0.12 : 0.18} />
              <stop offset="1" stopColor={strokeColor} stopOpacity={0} />
            </linearGradient>
            <radialGradient id={`nebGlow-${uid}`} cx="54%" cy="56%" r="48%">
              <stop offset="0" stopColor={strokeColor} stopOpacity={palette.isLight ? 0.14 : 0.2} />
              <stop offset="0.6" stopColor={accentColor} stopOpacity={palette.isLight ? 0.05 : 0.08} />
              <stop offset="1" stopColor={accentColor} stopOpacity={0} />
            </radialGradient>
          </defs>
          <rect width={340} height={208} fill={`url(#nebGlow-${uid})`} />
          <path d="M-12 194 C64 118 118 152 192 98 C246 58 292 72 352 18 L352 68 C294 114 252 108 198 144 C132 188 76 164 -12 216 Z" fill={`url(#nebA-${uid})`} />
          <path d="M-10 132 C58 76 124 94 188 52 C242 16 286 22 350 -8 L350 28 C288 64 238 66 176 102 C112 138 62 122 -10 164 Z" fill={`url(#nebB-${uid})`} />
          <path d="M28 214 C108 164 168 182 238 134 C284 102 316 106 352 74 L352 118 C312 152 276 156 224 184 C164 216 106 206 28 220 Z" fill={`url(#nebB-${uid})`} />
          <path d="M-8 184 C68 116 122 146 194 94 C248 56 294 70 348 22" fill="none" stroke={strokeColor} strokeOpacity={0.22 * lineScale} strokeWidth={1.05} />
          <path d="M36 212 C116 160 174 176 244 128 C288 98 318 102 350 74" fill="none" stroke={accentColor} strokeOpacity={0.18 * lineScale} strokeWidth={0.85} />
        </>
      )}

      {pattern === 'lattice' && (
        <>
          <path d={LATTICE_PRIMARY_PATH} fill="none" stroke={accentColor} strokeOpacity={0.2 * lineScale} strokeWidth={0.85} />
          <path d={LATTICE_SECONDARY_PATH} fill="none" stroke={strokeColor} strokeOpacity={0.12 * lineScale} strokeWidth={0.65} />
        </>
      )}

      {pattern === 'origami' && (
        <>
          {ORIGAMI_FACETS.map((facet, idx) => (
            <polygon
              key={idx}
              points={facet.points}
              fill={facet.shade === 'dark' ? '#000000' : facet.shade === 'accent' ? accentColor : strokeColor}
              fillOpacity={facet.shade === 'dark' ? (palette.isLight ? facet.opacity * 0.42 : facet.opacity) : facet.opacity * lineScale}
              stroke={strokeColor}
              strokeOpacity={0.11 * lineScale}
              strokeWidth={0.65}
            />
          ))}
        </>
      )}

      {pattern === 'meridian' && (
        <>
          <circle cx={MERIDIAN_CX} cy={MERIDIAN_CY} r={MERIDIAN_R} fill="none" stroke={strokeColor} strokeOpacity={0.2 * lineScale} strokeWidth={0.9} />
          <path d={MERIDIAN_LONGITUDE_PATH} fill="none" stroke={strokeColor} strokeOpacity={0.16 * lineScale} strokeWidth={0.75} />
          <path d={MERIDIAN_LATITUDE_PATH} fill="none" stroke={accentColor} strokeOpacity={0.18 * lineScale} strokeWidth={0.8} />
        </>
      )}

      {pattern === 'helix' && (
        <>
          <path d={HELIX_PRIMARY_PATH} fill="none" stroke={strokeColor} strokeOpacity={0.2 * lineScale} strokeWidth={0.8} />
          <path d={HELIX_SECONDARY_PATH} fill="none" stroke={accentColor} strokeOpacity={0.15 * lineScale} strokeWidth={0.7} />
        </>
      )}
    </svg>
  );
});
