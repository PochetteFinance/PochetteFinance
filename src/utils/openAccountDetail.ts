import type React from 'react';
import type { View } from 'react-native';
import { router } from 'expo-router';

export function openAccountDetailFromNode(
  accountId: string,
  node: React.ComponentRef<typeof View> | null | undefined,
  onLift?: (id: string) => void,
): void {
  if (node && typeof node.measureInWindow === 'function') {
    node.measureInWindow((x: number, y: number, width: number, height: number) => {
      onLift?.(accountId);
      router.push({
        pathname: '/accounts/[id]',
        params: {
          id: accountId,
          originX: String(Math.round(x)),
          originY: String(Math.round(y)),
          originW: String(Math.round(width)),
          originH: String(Math.round(height)),
        },
      });
    });
    return;
  }

  router.push({
    pathname: '/accounts/[id]',
    params: { id: accountId },
  });
}
