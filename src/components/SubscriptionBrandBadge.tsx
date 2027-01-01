import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { Text } from '@/components/Typography';
import { IconBadge } from '@/components/ui';
import { RADII, useTheme } from '@/theme';
import { BRAND_SVG_PATHS } from './subscriptionBrandPaths';
import { matchSubscriptionBrand, type BrandMatch } from '@/utils/subscriptionBrands';

export { matchSubscriptionBrand, type BrandMatch };

export interface SubscriptionBrandBadgeProps {
  title: string;
  isSubscription?: boolean;
  fallbackIcon?: string;
  fallbackColor?: string;
  size?: number;
}

export const SubscriptionBrandBadge = React.memo(function SubscriptionBrandBadge({
  title,
  isSubscription = false,
  fallbackIcon = 'repeat',
  fallbackColor,
  size = 40,
}: SubscriptionBrandBadgeProps) {
  const { colors } = useTheme();
  const brand = matchSubscriptionBrand(title);
  const pathData = brand?.slug ? BRAND_SVG_PATHS[brand.slug] : undefined;

  if (brand && pathData) {
    const iconSize = Math.round(size * 0.56);
    const isGemini = brand.slug === 'googlegemini';
    return (
      <View
        style={[
          styles.badge,
          {
            width: size,
            height: size,
            borderRadius: Math.round(size * 0.3),
            backgroundColor: brand.bg,
          },
        ]}
      >
        <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none">
          {isGemini ? (
            <Defs>
              <LinearGradient id="geminiSparkle" x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor="#4E86F5" />
                <Stop offset="52%" stopColor="#9B72CB" />
                <Stop offset="100%" stopColor="#D96570" />
              </LinearGradient>
            </Defs>
          ) : null}
          <Path d={pathData} fill={isGemini ? 'url(#geminiSparkle)' : brand.fg} />
        </Svg>
      </View>
    );
  }

  if (brand?.monogram) {
    const len = brand.monogram.length;
    return (
      <View
        style={[
          styles.badge,
          {
            width: size,
            height: size,
            borderRadius: Math.round(size * 0.3),
            backgroundColor: brand.bg,
          },
        ]}
      >
        <Text
          style={[
            styles.monogram,
            {
              color: brand.fg,
              fontSize: len >= 4 ? Math.round(size * 0.25) : len === 3 ? Math.round(size * 0.28) : len === 2 ? Math.round(size * 0.34) : Math.round(size * 0.44),
            },
          ]}
        >
          {brand.monogram}
        </Text>
      </View>
    );
  }

  if (isSubscription && title.trim().length > 0) {
    const initials = title
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('');
    const accentBg = fallbackColor ? `${fallbackColor}1E` : colors.accentSoft;
    const accentFg = fallbackColor ?? colors.accent;
    return (
      <View
        style={[
          styles.badge,
          {
            width: size,
            height: size,
            borderRadius: Math.round(size * 0.3),
            backgroundColor: accentBg,
          },
        ]}
      >
        <Text
          style={[
            styles.monogram,
            {
              color: accentFg,
              fontSize: initials.length > 1 ? Math.round(size * 0.34) : Math.round(size * 0.42),
            },
          ]}
        >
          {initials}
        </Text>
      </View>
    );
  }

  return (
    <IconBadge
      name={fallbackIcon}
      size={size}
      color={fallbackColor ?? colors.accent}
      backgroundColor={fallbackColor ? `${fallbackColor}1E` : colors.accentSoft}
    />
  );
});

const styles = StyleSheet.create({
  badge: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADII.md,
    flexShrink: 0,
  },
  monogram: {
    fontWeight: '800',
    letterSpacing: -0.4,
  },
});
