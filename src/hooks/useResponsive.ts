import { useMemo } from 'react';
import { Platform, useWindowDimensions, type ViewStyle } from 'react-native';
import { router } from 'expo-router';

export const BREAKPOINTS = {
  tablet: 768,
  desktop: 1024,
  wide: 1360,
} as const;

export const SIDEBAR_WIDTH = 256;

export interface LayoutMetrics {
  width: number;
  height: number;
  isWeb: boolean;
  isLandscape: boolean;
  isCompact: boolean;
  isTablet: boolean;
  isDesktop: boolean;
  isWideDesktop: boolean;
  /** True on desktop web or landscape tablets/laptops where horizontal split layouts fit cleanly */
  isWideLayout: boolean;
  sidebarWidth: number;
  contentWidth: number;
  columns: 1 | 2 | 3;
  pageMaxWidth: number;
}

export function computeLayoutMetrics(
  width: number,
  height: number,
  isWeb: boolean,
): LayoutMetrics {
  const safeWidth = Number.isFinite(width) && width > 0 ? width : 390;
  const safeHeight = Number.isFinite(height) && height > 0 ? height : 844;
  const isLandscape = safeWidth > safeHeight;
  const isCompact = safeWidth < BREAKPOINTS.tablet;
  const isTablet = safeWidth >= BREAKPOINTS.tablet && safeWidth < BREAKPOINTS.desktop;
  const isDesktop = isWeb && safeWidth >= BREAKPOINTS.desktop;
  const isWideDesktop = isWeb && safeWidth >= BREAKPOINTS.wide;
  const isWideLayout = isDesktop || (safeWidth >= BREAKPOINTS.tablet && isLandscape);
  const sidebarWidth = isDesktop ? SIDEBAR_WIDTH : 0;
  const contentWidth = Math.max(320, safeWidth - sidebarWidth);
  const columns: 1 | 2 | 3 = isWideDesktop ? 3 : isDesktop || isTablet ? 2 : 1;
  const pageMaxWidth = isWideDesktop ? 1240 : 1120;

  return {
    width: safeWidth,
    height: safeHeight,
    isWeb,
    isLandscape,
    isCompact,
    isTablet,
    isDesktop,
    isWideDesktop,
    isWideLayout,
    sidebarWidth,
    contentWidth,
    columns,
    pageMaxWidth,
  };
}

export function useResponsive(): LayoutMetrics {
  const { width, height } = useWindowDimensions();
  const isWeb = Platform.OS === 'web';
  return useMemo(
    () => computeLayoutMetrics(width, height, isWeb),
    [width, height, isWeb],
  );
}

/**
 * Returns a centered max-width container style for desktop web viewports,
 * leaving native mobile and narrow viewports untouched.
 */
export function getDesktopContainerStyle(
  isDesktop: boolean,
  maxWidth = 1120,
): ViewStyle | undefined {
  if (!isDesktop) return undefined;
  return {
    width: '100%',
    maxWidth,
    alignSelf: 'center',
  };
}

/**
 * Navigates back when history exists, otherwise falls back cleanly to a root route.
 * Essential on web when a user reloads or opens a deep link directly.
 */
export function safeGoBack(fallback: string = '/(tabs)'): void {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace(fallback as never);
  }
}
