import React from 'react';
import {
  Image,
  Platform,
  StyleSheet,
  View,
  type ImageSourcePropType,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { RADII, SPACING, useTheme } from '@/theme';
import type { HeroCardStyle } from '@/types/domain';
import { CarbonFiberCard } from './CarbonFiberCard';

export type HeroCardSurfaceTone = 'dark' | 'light' | 'theme';

export interface HeroCardPreset {
  id: HeroCardStyle;
  name: string;
  subtitle: string;
  material: 'carbon' | 'leather' | 'metal' | 'luxury' | 'minimal';
  /** Surface tone for inner content contrast; 'theme' adapts to app Light/Dark mode. */
  surfaceTone: HeroCardSurfaceTone;
  image?: ImageSourcePropType;
  /** Physical chassis base behind the rounded shell (creates subtle card edge thickness). */
  chassisBg: string;
  outerBorderDark: string;
  outerBorderLight: string;
  /** Inner machined bevel rim colors. */
  bevelTop: string;
  bevelSide: string;
  bevelBottom: string;
  /** Diagonal studio sheen gradient (top-left to bottom-right). */
  sheenColors: readonly [string, string, ...string[]];
  sheenLocations?: readonly [number, number, ...number[]];
  /** Subtle edge depth vignette strength (0 = none, 1 = full). */
  edgeDepth: number;
  /** Sparkline stroke colors tuned for crisp contrast on this finish. */
  netWorthLineColor: string;
  spendingLineColor: string;
}

const TEXTURES: Record<Exclude<HeroCardStyle, 'carbon_classic' | 'blank'>, ImageSourcePropType> = {
  carbon_twill: require('../../../assets/images/hero-cards/carbon-twill.jpg'),
  leather_black: require('../../../assets/images/hero-cards/leather-black.jpg'),
  leather_espresso: require('../../../assets/images/hero-cards/leather-espresso.jpg'),
  brushed_steel: require('../../../assets/images/hero-cards/brushed-steel.jpg'),
  rose_gold: require('../../../assets/images/hero-cards/rose-gold.jpg'),
  obsidian_gold: require('../../../assets/images/hero-cards/obsidian-gold.jpg'),
  emerald_marble: require('../../../assets/images/hero-cards/emerald-marble.jpg'),
  midnight_guilloche: require('../../../assets/images/hero-cards/midnight-guilloche.jpg'),
  aurora_glass: require('../../../assets/images/hero-cards/aurora-glass.jpg'),
  damascus_steel: require('../../../assets/images/hero-cards/damascus-steel.jpg'),
};

export const HERO_CARD_PRESETS: readonly HeroCardPreset[] = [
  {
    id: 'blank',
    name: 'Default',
    subtitle: 'Clean minimal, Light & Dark',
    material: 'minimal',
    surfaceTone: 'theme',
    chassisBg: '#0E0F12',
    outerBorderDark: 'rgba(255, 255, 255, 0.12)',
    outerBorderLight: 'rgba(15, 23, 42, 0.10)',
    bevelTop: 'rgba(255, 255, 255, 0.14)',
    bevelSide: 'rgba(255, 255, 255, 0.06)',
    bevelBottom: 'rgba(0, 0, 0, 0.35)',
    sheenColors: ['rgba(255, 255, 255, 0.04)', 'rgba(0, 0, 0, 0.04)'],
    edgeDepth: 0,
    netWorthLineColor: '#2D9D78',
    spendingLineColor: '#71717A',
  },
  {
    id: 'carbon_classic',
    name: 'Carbon Weave',
    subtitle: '2×2 twill graphite',
    material: 'carbon',
    surfaceTone: 'dark',
    chassisBg: '#050507',
    outerBorderDark: 'rgba(255, 255, 255, 0.16)',
    outerBorderLight: 'rgba(10, 11, 15, 0.45)',
    bevelTop: 'rgba(255, 255, 255, 0.28)',
    bevelSide: 'rgba(255, 255, 255, 0.10)',
    bevelBottom: 'rgba(0, 0, 0, 0.72)',
    sheenColors: ['rgba(255,255,255,0.12)', 'rgba(0,0,0,0.28)'],
    edgeDepth: 1,
    netWorthLineColor: '#34C796',
    spendingLineColor: '#E4E4E7',
  },
  {
    id: 'carbon_twill',
    name: 'Carbon Fiber',
    subtitle: 'Woven aerospace weave',
    material: 'carbon',
    surfaceTone: 'dark',
    image: TEXTURES.carbon_twill,
    chassisBg: '#060709',
    outerBorderDark: 'rgba(255, 255, 255, 0.16)',
    outerBorderLight: 'rgba(10, 11, 15, 0.48)',
    bevelTop: 'rgba(255, 255, 255, 0.28)',
    bevelSide: 'rgba(255, 255, 255, 0.10)',
    bevelBottom: 'rgba(0, 0, 0, 0.74)',
    sheenColors: [
      'rgba(255, 255, 255, 0.12)',
      'rgba(255, 255, 255, 0.02)',
      'rgba(0, 0, 0, 0.16)',
      'rgba(0, 0, 0, 0.36)',
    ],
    sheenLocations: [0, 0.32, 0.68, 1],
    edgeDepth: 0.9,
    netWorthLineColor: '#34C796',
    spendingLineColor: '#E4E4E7',
  },
  {
    id: 'leather_black',
    name: 'Black Leather',
    subtitle: 'Full-grain stitched hide',
    material: 'leather',
    surfaceTone: 'dark',
    image: TEXTURES.leather_black,
    chassisBg: '#0A0A0B',
    outerBorderDark: 'rgba(255, 255, 255, 0.12)',
    outerBorderLight: 'rgba(12, 12, 14, 0.55)',
    bevelTop: 'rgba(255, 255, 255, 0.16)',
    bevelSide: 'rgba(255, 255, 255, 0.06)',
    bevelBottom: 'rgba(0, 0, 0, 0.65)',
    sheenColors: [
      'rgba(255, 255, 255, 0.06)',
      'rgba(0, 0, 0, 0.02)',
      'rgba(0, 0, 0, 0.24)',
    ],
    sheenLocations: [0, 0.45, 1],
    edgeDepth: 0.55,
    netWorthLineColor: '#34C796',
    spendingLineColor: '#E4E4E7',
  },
  {
    id: 'leather_espresso',
    name: 'Espresso Leather',
    subtitle: 'Warm saddle-stitched hide',
    material: 'leather',
    surfaceTone: 'dark',
    image: TEXTURES.leather_espresso,
    chassisBg: '#1C130D',
    outerBorderDark: 'rgba(214, 175, 138, 0.22)',
    outerBorderLight: 'rgba(42, 26, 16, 0.55)',
    bevelTop: 'rgba(240, 210, 178, 0.20)',
    bevelSide: 'rgba(214, 175, 138, 0.08)',
    bevelBottom: 'rgba(18, 10, 5, 0.72)',
    sheenColors: [
      'rgba(255, 232, 206, 0.07)',
      'rgba(0, 0, 0, 0.04)',
      'rgba(18, 10, 5, 0.28)',
    ],
    sheenLocations: [0, 0.46, 1],
    edgeDepth: 0.55,
    netWorthLineColor: '#4AD9A8',
    spendingLineColor: '#F3E8DC',
  },
  {
    id: 'brushed_steel',
    name: 'Brushed Steel',
    subtitle: 'Machined stainless metal',
    material: 'metal',
    surfaceTone: 'light',
    image: TEXTURES.brushed_steel,
    chassisBg: '#6B727D',
    outerBorderDark: 'rgba(255, 255, 255, 0.34)',
    outerBorderLight: 'rgba(72, 80, 92, 0.42)',
    bevelTop: 'rgba(255, 255, 255, 0.85)',
    bevelSide: 'rgba(255, 255, 255, 0.42)',
    bevelBottom: 'rgba(54, 62, 74, 0.52)',
    sheenColors: [
      'rgba(255, 255, 255, 0.16)',
      'rgba(255, 255, 255, 0.02)',
      'rgba(255, 255, 255, 0.10)',
      'rgba(30, 36, 46, 0.12)',
    ],
    sheenLocations: [0, 0.3, 0.58, 1],
    edgeDepth: 0.2,
    netWorthLineColor: '#0E7A56',
    spendingLineColor: '#1E242D',
  },
  {
    id: 'rose_gold',
    name: 'Rose Gold',
    subtitle: 'Brushed champagne alloy',
    material: 'metal',
    surfaceTone: 'light',
    image: TEXTURES.rose_gold,
    chassisBg: '#8B6858',
    outerBorderDark: 'rgba(246, 214, 194, 0.36)',
    outerBorderLight: 'rgba(130, 92, 74, 0.42)',
    bevelTop: 'rgba(255, 245, 236, 0.82)',
    bevelSide: 'rgba(255, 232, 216, 0.38)',
    bevelBottom: 'rgba(104, 68, 52, 0.48)',
    sheenColors: [
      'rgba(255, 248, 242, 0.16)',
      'rgba(255, 240, 228, 0.02)',
      'rgba(255, 245, 236, 0.09)',
      'rgba(78, 48, 36, 0.14)',
    ],
    sheenLocations: [0, 0.32, 0.58, 1],
    edgeDepth: 0.2,
    netWorthLineColor: '#0E6E4E',
    spendingLineColor: '#2B1D17',
  },
  {
    id: 'obsidian_gold',
    name: 'Obsidian Gold',
    subtitle: 'Matte ceramic & gold rim',
    material: 'luxury',
    surfaceTone: 'dark',
    image: TEXTURES.obsidian_gold,
    chassisBg: '#090807',
    outerBorderDark: 'rgba(222, 192, 130, 0.34)',
    outerBorderLight: 'rgba(30, 25, 18, 0.58)',
    bevelTop: 'rgba(240, 214, 156, 0.36)',
    bevelSide: 'rgba(222, 192, 130, 0.16)',
    bevelBottom: 'rgba(0, 0, 0, 0.72)',
    sheenColors: [
      'rgba(245, 224, 174, 0.08)',
      'rgba(0, 0, 0, 0.02)',
      'rgba(0, 0, 0, 0.22)',
    ],
    sheenLocations: [0, 0.45, 1],
    edgeDepth: 0.45,
    netWorthLineColor: '#3ED19F',
    spendingLineColor: '#F2DEAE',
  },
  {
    id: 'emerald_marble',
    name: 'Emerald Marble',
    subtitle: 'Gold-veined green stone',
    material: 'luxury',
    surfaceTone: 'dark',
    image: TEXTURES.emerald_marble,
    chassisBg: '#05140E',
    outerBorderDark: 'rgba(212, 184, 118, 0.34)',
    outerBorderLight: 'rgba(8, 32, 22, 0.58)',
    bevelTop: 'rgba(232, 206, 146, 0.34)',
    bevelSide: 'rgba(212, 184, 118, 0.14)',
    bevelBottom: 'rgba(2, 12, 8, 0.74)',
    sheenColors: [
      'rgba(255, 248, 226, 0.09)',
      'rgba(0, 0, 0, 0.06)',
      'rgba(2, 14, 9, 0.32)',
    ],
    sheenLocations: [0, 0.45, 1],
    edgeDepth: 0.55,
    netWorthLineColor: '#5EE4B6',
    spendingLineColor: '#F4E4BC',
  },
  {
    id: 'midnight_guilloche',
    name: 'Midnight Guilloché',
    subtitle: 'Engraved watch-dial navy',
    material: 'luxury',
    surfaceTone: 'dark',
    image: TEXTURES.midnight_guilloche,
    chassisBg: '#08111F',
    outerBorderDark: 'rgba(186, 206, 232, 0.30)',
    outerBorderLight: 'rgba(12, 24, 44, 0.56)',
    bevelTop: 'rgba(216, 230, 248, 0.32)',
    bevelSide: 'rgba(186, 206, 232, 0.14)',
    bevelBottom: 'rgba(3, 8, 18, 0.74)',
    sheenColors: [
      'rgba(220, 235, 255, 0.09)',
      'rgba(0, 0, 0, 0.06)',
      'rgba(4, 10, 22, 0.34)',
    ],
    sheenLocations: [0, 0.48, 1],
    edgeDepth: 0.55,
    netWorthLineColor: '#4CE0AE',
    spendingLineColor: '#E2ECFA',
  },
  {
    id: 'aurora_glass',
    name: 'Aurora Glass',
    subtitle: 'Frosted dark prism glass',
    material: 'luxury',
    surfaceTone: 'dark',
    image: TEXTURES.aurora_glass,
    chassisBg: '#060B10',
    outerBorderDark: 'rgba(126, 226, 204, 0.28)',
    outerBorderLight: 'rgba(10, 18, 28, 0.52)',
    bevelTop: 'rgba(190, 246, 236, 0.36)',
    bevelSide: 'rgba(148, 200, 240, 0.16)',
    bevelBottom: 'rgba(4, 8, 16, 0.68)',
    sheenColors: [
      'rgba(255, 255, 255, 0.10)',
      'rgba(255, 255, 255, 0.01)',
      'rgba(0, 0, 0, 0.24)',
    ],
    sheenLocations: [0, 0.44, 1],
    edgeDepth: 0.45,
    netWorthLineColor: '#4EE6B8',
    spendingLineColor: '#E6F0FA',
  },
  {
    id: 'damascus_steel',
    name: 'Damascus Steel',
    subtitle: 'Forged etched alloy',
    material: 'metal',
    surfaceTone: 'dark',
    image: TEXTURES.damascus_steel,
    chassisBg: '#090A0C',
    outerBorderDark: 'rgba(255, 255, 255, 0.18)',
    outerBorderLight: 'rgba(12, 14, 18, 0.52)',
    bevelTop: 'rgba(255, 255, 255, 0.30)',
    bevelSide: 'rgba(255, 255, 255, 0.12)',
    bevelBottom: 'rgba(0, 0, 0, 0.74)',
    sheenColors: [
      'rgba(255, 255, 255, 0.12)',
      'rgba(255, 255, 255, 0.02)',
      'rgba(0, 0, 0, 0.16)',
      'rgba(0, 0, 0, 0.36)',
    ],
    sheenLocations: [0, 0.32, 0.68, 1],
    edgeDepth: 0.8,
    netWorthLineColor: '#34C796',
    spendingLineColor: '#E4E4E7',
  },
] as const;

const PRESET_MAP: Record<HeroCardStyle, HeroCardPreset> = HERO_CARD_PRESETS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<HeroCardStyle, HeroCardPreset>,
);

export function getHeroCardPreset(cardStyle?: HeroCardStyle): HeroCardPreset {
  if (cardStyle && cardStyle in PRESET_MAP) {
    return PRESET_MAP[cardStyle];
  }
  return PRESET_MAP.blank;
}

export function resolveHeroCardTone(
  cardStyle: HeroCardStyle | undefined,
  isDark: boolean,
): 'dark' | 'light' {
  const preset = getHeroCardPreset(cardStyle);
  if (preset.surfaceTone === 'theme') {
    return isDark ? 'dark' : 'light';
  }
  return preset.surfaceTone;
}

export interface HeroCardProps {
  cardStyle?: HeroCardStyle;
  children?: React.ReactNode;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  style?: StyleProp<ViewStyle>;
  /** Compact thumbnail mode for picker swatches (slightly smaller radius, lighter elevation). */
  compact?: boolean;
}

const PADDING_MAP = {
  none: 0,
  sm: SPACING.sm,
  md: SPACING.md,
  lg: SPACING.lg,
} as const;

export function HeroCard({
  cardStyle = 'blank',
  children,
  padding = 'lg',
  style,
  compact = false,
}: HeroCardProps) {
  const { colors, isDark } = useTheme();
  const preset = getHeroCardPreset(cardStyle);
  const radius = compact ? RADII.md : RADII.lg;

  if (preset.id === 'carbon_classic') {
    return (
      <CarbonFiberCard
        padding={padding}
        style={[
          compact && { borderRadius: radius, paddingBottom: 1.5 },
          style,
        ]}
      >
        {children}
      </CarbonFiberCard>
    );
  }

  // Theme-adaptive Minimal Blank card
  if (preset.id === 'blank') {
    const blankShadow: ViewStyle =
      Platform.OS === 'web'
        ? ({
            boxShadow: isDark
              ? '0 14px 28px -10px rgba(0, 0, 0, 0.72), 0 4px 12px -4px rgba(0, 0, 0, 0.5)'
              : '0 12px 26px -10px rgba(15, 23, 42, 0.14), 0 4px 10px -4px rgba(15, 23, 42, 0.08)',
          } as ViewStyle)
        : {
            shadowColor: isDark ? '#000000' : 'rgba(15, 23, 42, 0.25)',
            shadowOffset: { width: 0, height: compact ? 4 : 9 },
            shadowOpacity: isDark ? 0.5 : 0.12,
            shadowRadius: compact ? 8 : 16,
            elevation: isDark ? (compact ? 4 : 8) : compact ? 2.5 : 5.5,
          };

    return (
      <View
        style={[
          styles.blankChassis,
          blankShadow,
          {
            borderRadius: radius,
            borderColor: isDark ? 'rgba(255, 255, 255, 0.11)' : colors.border,
            backgroundColor: isDark ? '#121317' : colors.surface,
          },
          style,
        ]}
      >
        <View style={[styles.outerShell, { borderRadius: radius - 1, backgroundColor: isDark ? '#121317' : colors.surface }]}>
          <LinearGradient
            pointerEvents="none"
            colors={
              isDark
                ? ['#17191F', '#111216', '#0D0E12']
                : ['#FFFFFF', '#FAFBFD', '#F4F6F9']
            }
            locations={[0, 0.52, 1]}
            start={{ x: 0.1, y: 0 }}
            end={{ x: 0.9, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                borderRadius: radius - 1,
                borderTopWidth: 1,
                borderTopColor: isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.9)',
              },
            ]}
          />
          <View style={[styles.content, { padding: PADDING_MAP[padding] }]}>
            {children}
          </View>
        </View>
      </View>
    );
  }

  // Photorealistic image-backed premium cards
  const isLightMetal = preset.surfaceTone === 'light';
  const shadowStyle: ViewStyle =
    Platform.OS === 'web'
      ? ({
          boxShadow: isDark
            ? compact
              ? '0 8px 18px -6px rgba(0, 0, 0, 0.72), 0 0 0 1px rgba(255, 255, 255, 0.08)'
              : '0 20px 38px -10px rgba(0, 0, 0, 0.85), 0 8px 18px -4px rgba(0, 0, 0, 0.65), 0 0 0 1px rgba(255, 255, 255, 0.08)'
            : compact
              ? '0 8px 16px -6px rgba(9, 10, 14, 0.28), 0 2px 4px rgba(9, 10, 14, 0.14)'
              : '0 20px 36px -8px rgba(9, 10, 14, 0.38), 0 8px 16px -4px rgba(9, 10, 14, 0.24), 0 2px 4px rgba(9, 10, 14, 0.14)',
        } as ViewStyle)
      : {
          shadowColor: isDark ? '#000000' : 'rgba(15, 23, 42, 0.30)',
          shadowOffset: { width: 0, height: compact ? 6 : 12 },
          shadowOpacity: isDark ? (compact ? 0.48 : 0.68) : compact ? 0.18 : 0.25,
          shadowRadius: compact ? 10 : 18,
          elevation: isDark ? (compact ? 6 : 14) : compact ? 3.5 : 8,
        };

  return (
    <View
      style={[
        styles.shadowChassis,
        shadowStyle,
        {
          borderRadius: radius,
          backgroundColor: preset.chassisBg,
          borderColor: isDark ? preset.outerBorderDark : preset.outerBorderLight,
          paddingBottom: compact ? 1.5 : 2.5,
        },
        style,
      ]}
    >
      <View
        style={[
          styles.outerShell,
          {
            borderRadius: radius - 1,
            backgroundColor: preset.chassisBg,
          },
        ]}
      >
        {/* Layer 1: High-Resolution Photorealistic Material Texture */}
        {preset.image ? (
          <Image
            source={preset.image}
            resizeMode={preset.material === 'leather' ? 'stretch' : 'cover'}
            fadeDuration={0}
            style={styles.textureImage}
          />
        ) : null}

        {/* Layer 2: Material-Calibrated Studio Specular Reflection */}
        <LinearGradient
          pointerEvents="none"
          colors={preset.sheenColors}
          locations={preset.sheenLocations}
          start={{ x: 0.06, y: 0 }}
          end={{ x: 0.94, y: 1 }}
          style={StyleSheet.absoluteFill}
        />

        {/* Layer 3: Subtle Center Legibility Polish & Sculpted 3D Inner Edge Depth */}
        {preset.edgeDepth > 0 ? (
          <>
            <LinearGradient
              pointerEvents="none"
              colors={[
                'rgba(0, 0, 0, 0)',
                'rgba(0, 0, 0, 0)',
                `rgba(0, 0, 0, ${(0.38 * preset.edgeDepth).toFixed(2)})`,
              ]}
              locations={[0, 0.76, 1]}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient
              pointerEvents="none"
              colors={[
                `rgba(0, 0, 0, ${(0.28 * preset.edgeDepth).toFixed(2)})`,
                'rgba(0, 0, 0, 0)',
                'rgba(0, 0, 0, 0)',
                `rgba(0, 0, 0, ${(0.30 * preset.edgeDepth).toFixed(2)})`,
              ]}
              locations={[0, 0.08, 0.92, 1]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={StyleSheet.absoluteFill}
            />
          </>
        ) : null}

        {/* Soft contrast scrim on bright metallic finishes so dark ink & sparkline pop */}
        {isLightMetal ? (
          <LinearGradient
            pointerEvents="none"
            colors={[
              'rgba(255, 255, 255, 0.14)',
              'rgba(255, 255, 255, 0.04)',
              'rgba(255, 255, 255, 0.12)',
            ]}
            locations={[0, 0.5, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        ) : null}

        {/* Layer 4: CNC-Chamfered Inner Metallic/Material Rim */}
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            styles.innerBevel,
            {
              borderRadius: radius - 1,
              borderTopColor: preset.bevelTop,
              borderLeftColor: preset.bevelSide,
              borderRightColor: preset.bevelSide,
              borderBottomColor: preset.bevelBottom,
            },
          ]}
        />

        {/* Content */}
        <View style={[styles.content, { padding: PADDING_MAP[padding] }]}>
          {children}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shadowChassis: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    paddingBottom: 2.5,
  },
  blankChassis: {
    borderRadius: RADII.lg,
    borderWidth: 1,
  },
  outerShell: {
    borderRadius: RADII.lg - 1,
    overflow: 'hidden',
    position: 'relative',
  },
  textureImage: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
  },
  innerBevel: {
    borderTopWidth: 1.25,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderBottomWidth: 1,
  },
  content: {
    position: 'relative',
    zIndex: 1,
  },
});
