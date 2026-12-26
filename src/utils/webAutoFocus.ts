import { useEffect, type RefObject } from 'react';
import { Platform } from 'react-native';

const FOCUSABLE_INPUT_SELECTOR = [
  'input:not([disabled]):not([readonly]):not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="button"]):not([type="submit"])',
  'textarea:not([disabled]):not([readonly])',
].join(', ');

function resolveDomNode(refValue: unknown): HTMLElement | null {
  if (!refValue || typeof refValue !== 'object') return null;
  const candidate = refValue as {
    querySelector?: unknown;
    _node?: unknown;
  };
  if (typeof candidate.querySelector === 'function') {
    return refValue as HTMLElement;
  }
  if (candidate._node && typeof (candidate._node as { querySelector?: unknown }).querySelector === 'function') {
    return candidate._node as HTMLElement;
  }
  return null;
}

/**
 * On web, automatically focuses the first enabled text input/textarea inside a
 * modal or sheet container when it opens so desktop users can start typing immediately.
 */
export function useWebAutoFocusFirstField(
  visible: boolean,
  containerRef: RefObject<unknown>,
  enabled = true,
) {
  useEffect(() => {
    if (Platform.OS !== 'web' || !visible || !enabled || typeof document === 'undefined') {
      return;
    }

    let cancelled = false;
    const tryFocus = () => {
      if (cancelled) return false;
      const root = resolveDomNode(containerRef.current);
      if (!root) return false;

      const active = document.activeElement;
      if (active && root.contains(active) && active !== root) {
        return true;
      }

      const firstField = root.querySelector<HTMLElement>(FOCUSABLE_INPUT_SELECTOR);
      if (!firstField) return false;

      try {
        firstField.focus({ preventScroll: true });
      } catch {
        firstField.focus();
      }
      return true;
    };

    let timer: ReturnType<typeof setTimeout> | undefined;
    const raf = requestAnimationFrame(() => {
      if (!tryFocus()) {
        // Fallback tick for Modal portals that finish mounting slightly after rAF
        timer = setTimeout(() => {
          tryFocus();
        }, 70);
      }
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [visible, enabled, containerRef]);
}
