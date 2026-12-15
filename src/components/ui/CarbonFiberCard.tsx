import React, { useId } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, {
  Defs,
  Pattern,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { getElevation, RADII, SPACING, useTheme } from '@/theme';

export interface CarbonFiberCardProps {
  children: React.ReactNode;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  style?: StyleProp<ViewStyle>;
}

const PADDING_MAP = {
  none: 0,
  sm: SPACING.sm,
  md: SPACING.md,
  lg: SPACING.lg,
} as const;

// Tight, realistic 3K 2x2 twill carbon fiber geometry on a seamless 12x12 tile
// (4x4 grid of 3x3 cells). Pure layered solid facets avoid nested SVG gradient-in-pattern
// bugs on iOS/Android while rendering crisp anisotropic tow highlights and tuck shadows.
const HORIZONTAL_TOWS = [
  { key: 'h0', x: 0.25, y: 0.25 },
  { key: 'h1a', x: 9.25, y: 3.25 },
  { key: 'h1b', x: -2.75, y: 3.25 },
  { key: 'h2', x: 6.25, y: 6.25 },
  { key: 'h3', x: 3.25, y: 9.25 },
] as const;

const VERTICAL_TOWS = [
  { key: 'v0', x: 0.25, y: 6.25 },
  { key: 'v1', x: 3.25, y: 3.25 },
  { key: 'v2', x: 6.25, y: 0.25 },
  { key: 'v3a', x: 9.25, y: 9.25 },
  { key: 'v3b', x: 9.25, y: -2.75 },
] as const;

/**
 * Photorealistic 3K 2x2 twill carbon fiber hero card with crisp anisotropic
 * weave facets, studio radial vignette, diagonal satin clear-coat sheen,
 * and CNC-chamfered metallic bevel.
 */
export function CarbonFiberCard({
  children,
  padding = 'lg',
  style,
}: CarbonFiberCardProps) {
  const { isDark } = useTheme();
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');

  const patternId = `cf_twill_${uid}`;
  const vignetteId = `cf_vig_${uid}`;

  return (
    <View
      style={[
        styles.outerShell,
        getElevation(3, isDark),
        {
          borderColor: isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(12, 13, 16, 0.42)',
        },
        style,
      ]}
    >
      {/* Layer 1: Crisp 12x12 2x2 Twill Carbon Fiber Weave + Studio Vignette */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%">
          <Defs>
            <Pattern
              id={patternId}
              patternUnits="userSpaceOnUse"
              width={12}
              height={12}
            >
              {/* Deep carbon resin matrix */}
              <Rect x={0} y={0} width={12} height={12} fill="#07080A" />

              {/* Horizontal warp tows (brighter anisotropic graphite sheen) */}
              {HORIZONTAL_TOWS.map((tow) => (
                <React.Fragment key={tow.key}>
                  <Rect
                    x={tow.x}
                    y={tow.y}
                    width={5.5}
                    height={2.5}
                    rx={0.45}
                    fill="#181A20"
                  />
                  <Rect
                    x={tow.x + 0.65}
                    y={tow.y + 0.3}
                    width={4.2}
                    height={1.25}
                    rx={0.35}
                    fill="#2D313B"
                  />
                  <Rect
                    x={tow.x + 1.1}
                    y={tow.y + 0.5}
                    width={3.3}
                    height={0.55}
                    rx={0.25}
                    fill="#4A5060"
                    fillOpacity={0.72}
                  />
                  {/* Weave tuck-under shadows at ends */}
                  <Rect
                    x={tow.x}
                    y={tow.y}
                    width={0.7}
                    height={2.5}
                    fill="#060709"
                    fillOpacity={0.68}
                  />
                  <Rect
                    x={tow.x + 4.8}
                    y={tow.y}
                    width={0.7}
                    height={2.5}
                    fill="#060709"
                    fillOpacity={0.68}
                  />
                </React.Fragment>
              ))}

              {/* Vertical weft tows (deeper perpendicular reflection for diagonal contrast) */}
              {VERTICAL_TOWS.map((tow) => (
                <React.Fragment key={tow.key}>
                  <Rect
                    x={tow.x}
                    y={tow.y}
                    width={2.5}
                    height={5.5}
                    rx={0.45}
                    fill="#101216"
                  />
                  <Rect
                    x={tow.x + 0.35}
                    y={tow.y + 0.65}
                    width={1.25}
                    height={4.2}
                    rx={0.35}
                    fill="#20232B"
                  />
                  <Rect
                    x={tow.x + 0.55}
                    y={tow.y + 1.1}
                    width={0.55}
                    height={3.3}
                    rx={0.25}
                    fill="#363B47"
                    fillOpacity={0.55}
                  />
                  {/* Weave tuck-under shadows at top/bottom */}
                  <Rect
                    x={tow.x}
                    y={tow.y}
                    width={2.5}
                    height={0.7}
                    fill="#060709"
                    fillOpacity={0.68}
                  />
                  <Rect
                    x={tow.x}
                    y={tow.y + 4.8}
                    width={2.5}
                    height={0.7}
                    fill="#060709"
                    fillOpacity={0.68}
                  />
                </React.Fragment>
              ))}
            </Pattern>

            {/* Soft studio lighting dome & edge vignette */}
            <RadialGradient id={vignetteId} cx="28%" cy="18%" rx="82%" ry="88%">
              <Stop offset="0%" stopColor="#FFFFFF" stopOpacity={0.09} />
              <Stop offset="48%" stopColor="#000000" stopOpacity={0.04} />
              <Stop offset="100%" stopColor="#000000" stopOpacity={0.56} />
            </RadialGradient>
          </Defs>

          <Rect x={0} y={0} width="100%" height="100%" fill={`url(#${patternId})`} />
          <Rect x={0} y={0} width="100%" height="100%" fill={`url(#${vignetteId})`} />
        </Svg>
      </View>

      {/* Layer 2: Satin Clear-Coat Diagonal Reflection Sweep */}
      <LinearGradient
        pointerEvents="none"
        colors={[
          'rgba(255, 255, 255, 0.13)',
          'rgba(255, 255, 255, 0.02)',
          'rgba(255, 255, 255, 0.08)',
          'rgba(0, 0, 0, 0.14)',
          'rgba(0, 0, 0, 0.36)',
        ]}
        locations={[0, 0.22, 0.42, 0.7, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Layer 3: CNC-Chamfered Inner Top Specular Rim */}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.innerBevel]} />

      {/* Card Content */}
      <View style={[styles.content, { padding: PADDING_MAP[padding] }]}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outerShell: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    backgroundColor: '#090A0D',
    overflow: 'hidden',
    position: 'relative',
  },
  innerBevel: {
    borderRadius: RADII.lg - 1,
    borderTopWidth: 1,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.22)',
    borderLeftColor: 'rgba(255, 255, 255, 0.08)',
    borderRightColor: 'rgba(255, 255, 255, 0.08)',
    borderBottomColor: 'rgba(0, 0, 0, 0.6)',
  },
  content: {
    position: 'relative',
    zIndex: 1,
  },
});
