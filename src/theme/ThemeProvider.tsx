import React, { createContext, useContext, useEffect, useMemo } from 'react';
import { Appearance, Platform, useColorScheme } from 'react-native';
import type { AccentPreset, AppearanceMode } from '@/types/domain';
import { buildThemeColors, type ThemeColors } from './tokens';

interface ThemeContextValue {
  colors: ThemeColors;
  isDark: boolean;
  appearanceMode: AppearanceMode;
  accentPreset: AccentPreset;
  reducedMotion: boolean;
}

const defaultColors = buildThemeColors(true, 'jade');

const ThemeContext = createContext<ThemeContextValue>({
  colors: defaultColors,
  isDark: true,
  appearanceMode: 'system',
  accentPreset: 'jade',
  reducedMotion: false,
});

interface ThemeProviderProps {
  appearanceMode: AppearanceMode;
  accentPreset: AccentPreset;
  reducedMotion?: boolean;
  children: React.ReactNode;
}

export function AppThemeProvider({
  appearanceMode,
  accentPreset,
  reducedMotion = false,
  children,
}: ThemeProviderProps) {
  const systemScheme = useColorScheme();
  const isDark =
    appearanceMode === 'dark' || (appearanceMode === 'system' && systemScheme !== 'light');

  const value = useMemo<ThemeContextValue>(
    () => ({
      colors: buildThemeColors(isDark, accentPreset),
      isDark,
      appearanceMode,
      accentPreset,
      reducedMotion,
    }),
    [isDark, appearanceMode, accentPreset, reducedMotion],
  );

  useEffect(() => {
    if (Platform.OS === 'web') {
      if (typeof document !== 'undefined') {
        const bg = value.colors.background;
        document.documentElement.style.backgroundColor = bg;
        document.body.style.backgroundColor = bg;
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute('content', bg);
      }
      return;
    }
    try {
      Appearance.setColorScheme(appearanceMode === 'system' ? 'unspecified' : appearanceMode);
    } catch {
      // Ignore on environments where overriding color scheme is unsupported.
    }
  }, [appearanceMode, value.colors.background]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
