import { describe, expect, test } from '@jest/globals';
import {
  dockBottom,
  dockClearance,
  dockDestination,
  dockPosition,
  iosNativeTabBarHeight,
  voiceDockTabClearance,
} from '../src/components/ui/dockGeometry';

describe('floating navigation', () => {
  test.each([278, 348, 450])('selects by position within a %i pt track', (width) => {
    for (const index of [0, 1, 3, 4]) {
      expect(dockDestination(dockPosition((index + 0.5) * width / 5, width), 0)).toBe(index);
      expect(dockDestination(dockPosition(width / 2, width), index)).toBe(index);
    }
  });
  test('keeps the lens inside the track during overshoot or initial layout', () => {
    expect(dockPosition(-45, 348)).toBe(0);
    expect(dockPosition(500, 348)).toBe(4);
    expect(dockPosition(44, 0)).toBe(0);
  });
  test.each([0, 24, 34, 48, 72])('leaves room for the dock above a %i pt inset', (inset) => {
    expect(dockBottom(inset)).toBeGreaterThan(inset);
    expect(dockClearance(inset)).toBeGreaterThanOrEqual(dockBottom(inset) + 66 + 16);
    expect(voiceDockTabClearance(inset, false)).toBe(dockClearance(inset) + 6);
    expect(voiceDockTabClearance(inset, true)).toBe(iosNativeTabBarHeight(inset) + 12);
    expect(voiceDockTabClearance(inset, true)).toBeGreaterThan(iosNativeTabBarHeight(inset));
  });
});
