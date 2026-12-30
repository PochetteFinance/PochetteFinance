// The center action is not a selectable route. Router order may differ.
export const dockSlots: readonly string[] = ['index', 'activity', 'add', 'insights', 'more'];

export function dockPosition(x: number, width: number) {
  'worklet';
  return width > 0 ? Math.max(0, Math.min(4, x * 5 / width - 0.5)) : 0;
}

export function dockDestination(position: number, current: number) {
  'worklet';
  const slot = Math.round(position);
  return slot === 2 ? current : slot;
}

export function dockBottom(inset: number) {
  return Math.max(12, inset + 8);
}

export function dockClearance(inset: number) {
  return dockBottom(inset) + 86;
}

export function iosNativeTabBarHeight(inset: number) {
  return Math.max(inset, 12) + 66;
}

export function voiceDockTabClearance(inset: number, usesNativeIosTabBar: boolean) {
  return usesNativeIosTabBar ? iosNativeTabBarHeight(inset) + 12 : dockClearance(inset) + 6;
}
