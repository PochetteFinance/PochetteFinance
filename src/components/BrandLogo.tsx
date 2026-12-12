import React from 'react';
import Svg, { Rect, Path, Circle } from 'react-native-svg';
import { useTheme } from '@/theme';

interface BrandLogoProps {
  size?: number;
  monochrome?: boolean;
  inverted?: boolean;
}

/**
 * Mizan geometric emblem:
 * Two precision-balanced architectural pillars suspended above a refined fulcrum arc.
 */
export function BrandLogo({ size = 36, monochrome = false, inverted = false }: BrandLogoProps) {
  const { colors } = useTheme();
  const primary = inverted ? colors.textInverse : colors.textPrimary;
  const accent = monochrome ? primary : colors.accent;

  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      {/* Precision fulcrum arc */}
      <Path
        d="M12 45C19.5 39.5 44.5 39.5 52 45"
        stroke={primary}
        strokeWidth={3.5}
        strokeLinecap="round"
      />
      {/* Left balance pillar (monochrome primary) */}
      <Rect x={14} y={20} width={11} height={17} rx={3.5} fill={primary} />
      {/* Center tall pillar (accent jade) */}
      <Rect x={26.5} y={12} width={11} height={25} rx={3.5} fill={accent} />
      {/* Right counter-balance pillar */}
      <Rect x={39} y={24} width={11} height={13} rx={3.5} fill={primary} opacity={0.45} />
      {/* Fulcrum point */}
      <Circle cx={32} cy={49.5} r={3} fill={accent} />
    </Svg>
  );
}
