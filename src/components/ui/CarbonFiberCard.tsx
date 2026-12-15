import React, { useId } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, {
  Defs,
  LinearGradient as SvgLinearGradient,
  Pattern,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { RADII, SPACING, useTheme } from '@/theme';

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

// 2x2 twill carbon fiber geometry on a 16x16 seamless tile (4x4 grid of 4x4 cells).
// Each fiber bundle ("tow") spans 2 cells (7.4 x 3.4) with a 0.6px deep-resin channel.
const HORIZONTAL_TOWS = [
  { key: 'h0', x: 0.3, y: 0.3 },
  { key: 'h1a', x: 12.3, y: 4.3 },
  { key: 'h1b', x: -3.7, y: 4.3 },
  { key: 'h2', x: 8.3, y: 8.3 },
  { key: 'h3', x: 4.3, y: 12.3 },
] as const;

const VERTICAL_TOWS = [
  { key: 'v0', x: 0.3, y: 8.3 },
  { key: 'v1', x: 4.3, y: 4.3 },
  { key: 'v2', x: 8.3, y: 0.3 },
  { key: 'v3a', x: 12.3, y: 12.3 },
  { key: 'v3b', x: 12.3, y: -3.7 },
] as const;

/**
 * Photorealistic 2x2 twill carbon fiber hero card with anisotropic tow shading,
 * tuck-under weave shadows, epoxy clear-coat diagonal sheen, studio vignette,
 * and a CNC-chamfered metallic rim.
 */
export function CarbonFiberCard({
  children,
  padding = 'lg',
  style,
}: CarbonFiberCardProps) {
  const { isDark } = useTheme();
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');

  const patternId = `cf_weave_${uid}`;
  const hTowId = `cf_htow_${uid}`;
  const hTuckId = `cf_htuck_${uid}`;
  const vTowId = `cf_vtow_${uid}`;
  const vTuckId = `cf_vtuck_${uid}`;
  const vignetteId = `cf_vig_${uid}`;

  const shadowStyle: ViewStyle =
    Platform.OS === 'web'
      ? ({
          boxShadow: isDark
            ? '0 20px 38px -10px rgba(0, 0, 0, 0.85), 0 8px 18px -4px rgba(0, 0, 0, 0.65), 0 0 0 1px rgba(255, 255, 255, 0.08)'
            : '0 20px 36px -8px rgba(9, 10, 14, 0.42), 0 8px 16px -4px rgba(9, 10, 14, 0.28), 0 2px 4px rgba(9, 10, 14, 0.16)',
        } as ViewStyle)
      : {
          shadowColor: '#000000',
          shadowOffset: { width: 0, height: 14 },
          shadowOpacity: isDark ? 0.68 : 0.34,
          shadowRadius: 22,
          elevation: 14,
        };

  return (
    <View
      style={[
        styles.shadowChassis,
        shadowStyle,
        {
          borderColor: isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(10, 11, 15, 0.45)',
        },
        style,
      ]}
    >
      <View style={styles.outerShell}>
      {/* Layer 1: Seamless 2x2 Twill Carbon Fiber Weave + Studio Vignette */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%">
          <Defs>
            {/* Horizontal warp tow: bright anisotropic graphite crest */}
            <SvgLinearGradient id={hTowId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor="#1B1D22" />
              <Stop offset="30%" stopColor="#3E424B" />
              <Stop offset="58%" stopColor="#26282F" />
              <Stop offset="100%" stopColor="#0C0D10" />
            </SvgLinearGradient>

            {/* Horizontal tow tuck-under shadow at left & right weave crossings */}
            <SvgLinearGradient id={hTuckId} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0%" stopColor="#050507" stopOpacity={0.78} />
              <Stop offset="22%" stopColor="#050507" stopOpacity={0} />
              <Stop offset="78%" stopColor="#050507" stopOpacity={0} />
              <Stop offset="100%" stopColor="#050507" stopOpacity={0.78} />
            </SvgLinearGradient>

            {/* Vertical weft tow: deeper perpendicular reflection for authentic contrast */}
            <SvgLinearGradient id={vTowId} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0%" stopColor="#0C0D10" />
              <Stop offset="34%" stopColor="#282B32" />
              <Stop offset="66%" stopColor="#17191E" />
              <Stop offset="100%" stopColor="#090A0C" />
            </SvgLinearGradient>

            {/* Vertical tow tuck-under shadow at top & bottom weave crossings */}
            <SvgLinearGradient id={vTuckId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor="#050507" stopOpacity={0.78} />
              <Stop offset="22%" stopColor="#050507" stopOpacity={0} />
              <Stop offset="78%" stopColor="#050507" stopOpacity={0} />
              <Stop offset="100%" stopColor="#050507" stopOpacity={0.78} />
            </SvgLinearGradient>

            {/* Seamless 16x16 2x2 Twill Pattern */}
            <Pattern
              id={patternId}
              patternUnits="userSpaceOnUse"
              width={16}
              height={16}
            >
              {/* Deep epoxy resin matrix base */}
              <Rect x={0} y={0} width={16} height={16} fill="#08090B" />

              {HORIZONTAL_TOWS.map((tow) => (
                <React.Fragment key={tow.key}>
                  <Rect
                    x={tow.x}
                    y={tow.y}
                    width={7.4}
                    height={3.4}
                    rx={0.7}
                    fill={`url(#${hTowId})`}
                  />
                  <Rect
                    x={tow.x}
                    y={tow.y}
                    width={7.4}
                    height={3.4}
                    rx={0.7}
                    fill={`url(#${hTuckId})`}
                  />
                </React.Fragment>
              ))}

              {VERTICAL_TOWS.map((tow) => (
                <React.Fragment key={tow.key}>
                  <Rect
                    x={tow.x}
                    y={tow.y}
                    width={3.4}
                    height={7.4}
                    rx={0.7}
                    fill={`url(#${vTowId})`}
                  />
                  <Rect
                    x={tow.x}
                    y={tow.y}
                    width={3.4}
                    height={7.4}
                    rx={0.7}
                    fill={`url(#${vTuckId})`}
                  />
                </React.Fragment>
              ))}
            </Pattern>

            {/* Studio lighting radial vignette */}
            <RadialGradient id={vignetteId} cx="32%" cy="20%" rx="78%" ry="85%">
              <Stop offset="0%" stopColor="#FFFFFF" stopOpacity={0.08} />
              <Stop offset="52%" stopColor="#000000" stopOpacity={0.04} />
              <Stop offset="100%" stopColor="#000000" stopOpacity={0.52} />
            </RadialGradient>
          </Defs>

          <Rect x={0} y={0} width="100%" height="100%" fill={`url(#${patternId})`} />
          <Rect x={0} y={0} width="100%" height="100%" fill={`url(#${vignetteId})`} />
        </Svg>
      </View>

      {/* Layer 2: Epoxy Clear-Coat Diagonal Specular Reflection */}
      <LinearGradient
        pointerEvents="none"
        colors={[
          'rgba(255, 255, 255, 0.14)',
          'rgba(255, 255, 255, 0.03)',
          'rgba(255, 255, 255, 0.09)',
          'rgba(0, 0, 0, 0.18)',
          'rgba(0, 0, 0, 0.34)',
        ]}
        locations={[0, 0.24, 0.44, 0.72, 1]}
        start={{ x: 0.05, y: 0 }}
        end={{ x: 0.95, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Layer 3: Sculpted 3D Inner Edge Shadows (bottom & side depth) */}
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0.42)']}
        locations={[0, 0.78, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(0, 0, 0, 0.34)', 'rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0.38)']}
        locations={[0, 0.08, 0.92, 1]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Layer 4: CNC-Chamfered Inner Top Specular Rim */}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.innerBevel]} />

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
    backgroundColor: '#050507',
    paddingBottom: 2.5,
  },
  outerShell: {
    borderRadius: RADII.lg - 1,
    backgroundColor: '#0A0B0D',
    overflow: 'hidden',
    position: 'relative',
  },
  innerBevel: {
    borderRadius: RADII.lg - 1,
    borderTopWidth: 1.25,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.28)',
    borderLeftColor: 'rgba(255, 255, 255, 0.11)',
    borderRightColor: 'rgba(255, 255, 255, 0.09)',
    borderBottomColor: 'rgba(0, 0, 0, 0.72)',
  },
  content: {
    position: 'relative',
    zIndex: 1,
  },
});
