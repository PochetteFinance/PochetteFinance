import { Platform } from 'react-native';

type EscapeHandler = () => void;

const stack: EscapeHandler[] = [];
let listening = false;

function handleKeyDown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || stack.length === 0) return;
  const top = stack[stack.length - 1];
  event.preventDefault();
  event.stopImmediatePropagation();
  top();
}

function syncListener() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  if (stack.length > 0 && !listening) {
    window.addEventListener('keydown', handleKeyDown, true);
    listening = true;
  } else if (stack.length === 0 && listening) {
    window.removeEventListener('keydown', handleKeyDown, true);
    listening = false;
  }
}

/**
 * Registers a LIFO Escape key handler on web so only the topmost open
 * modal, picker, or sheet responds to Escape without propagating to parents.
 */
export function registerEscapeHandler(handler: EscapeHandler): () => void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return () => {};
  }
  stack.push(handler);
  syncListener();
  return () => {
    const idx = stack.lastIndexOf(handler);
    if (idx !== -1) stack.splice(idx, 1);
    syncListener();
  };
}
