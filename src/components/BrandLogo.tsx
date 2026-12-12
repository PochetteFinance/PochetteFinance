import React from 'react';
import { AssistantMark } from '@/components/AssistantMark';
import { useTheme } from '@/theme';

export function BrandLogo({ size = 36, inverted = false }: { size?: number; monochrome?: boolean; inverted?: boolean }) {
  const { colors } = useTheme();
  return <AssistantMark size={size} color={inverted ? colors.textInverse : colors.textPrimary} />;
}
