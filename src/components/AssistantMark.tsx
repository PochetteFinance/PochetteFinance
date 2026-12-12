import React from 'react';
import { Image } from 'react-native';
import { useTheme } from '@/theme';

export function AssistantMark({ size = 24, color }: { size?: number; color?: string }) {
  const { colors } = useTheme();
  return <Image source={require('../../assets/images/pochette-mark.png')}
    style={{ width: size, height: size, tintColor: color ?? colors.textPrimary }}
    accessibilityIgnoresInvertColors />;
}
