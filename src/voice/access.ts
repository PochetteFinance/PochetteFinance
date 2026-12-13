import { createContext } from 'react';

export const VoiceAccess = createContext<{ unlocked: boolean; check: () => boolean }>({
  unlocked: false,
  check: () => false,
});

export function voiceScope(hydrated: boolean, onboarded: boolean, configured: boolean,
  identity: string | null, ledgerOwner?: string): string | null {
  if (!hydrated || !onboarded) return null;
  if (ledgerOwner && ledgerOwner !== identity) return null;
  return configured ? identity : 'local';
}

export function isQuickVoiceLink(url: string): boolean {
  return /^pochette:\/\/voice\/?$/.test(url);
}
