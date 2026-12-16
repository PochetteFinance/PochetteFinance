import { useContext, useEffect, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import * as Linking from 'expo-linking';
import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';
import { canUseProMembership, useMembershipAccess } from '@/membership/access';
import { useFinanceStore } from '@/store/useFinanceStore';
import { isQuickVoiceLink, VoiceAccess, voiceScope } from './access';
import { androidCapture, iosCapture } from '@/capture/native';

export interface VoicePreferences {
  enabled: boolean;
  spoken: boolean;
  autoListen: boolean;
  wakePhrase: boolean;
  wakeOnHey: boolean;
  haptics: boolean;
  voiceId?: string;
  speed: number;
  expenseAccount?: string;
  incomeAccount?: string;
  currency?: string;
  autoSave: boolean;
  history: boolean;
}

const defaults: VoicePreferences = {
  enabled: true, spoken: false, autoListen: true, wakePhrase: false, wakeOnHey: false, haptics: true, speed: 0.95, autoSave: false, history: false,
};
type Profile = { preferences: VoicePreferences; entries: string[] };
const profiles = create<Record<string, Profile>>(() => ({}));
const empty: Profile = { preferences: defaults, entries: [] };
const pending = new Map<string, Promise<void>>();
const writes = new Map<string, Promise<void>>();
const secureOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const key = (scope: string) => `pochette.voice.${scope}`;
const validScope = (scope: string) => /^[A-Za-z0-9_-]+$/.test(scope);

function load(scope: string) {
  if (profiles.getState()[scope] || pending.has(scope)) return;
  const task = (async () => {
    let profile = empty;
    if (Platform.OS !== 'web' && validScope(scope)) {
      try {
        const stored = await SecureStore.getItemAsync(key(scope), secureOptions);
        if (stored) {
          const parsed = JSON.parse(stored) as Profile;
          const preferences = { ...defaults, ...parsed.preferences };
          profile = { preferences, entries: preferences.history && Array.isArray(parsed.entries) ? parsed.entries : [] };
        }
      } catch {
        // A locked or unavailable keychain leaves the feature at its private defaults.
      }
    }
    profiles.setState({ [scope]: profile });
  })().finally(() => pending.delete(scope));
  pending.set(scope, task);
}

function save(scope: string, profile: Profile) {
  profiles.setState({ [scope]: profile });
  if (Platform.OS === 'web' || !validScope(scope)) return;
  const write = (writes.get(scope) ?? Promise.resolve())
    .then(() => SecureStore.setItemAsync(key(scope), JSON.stringify(profile), secureOptions))
    .catch(() => {});
  writes.set(scope, write);
  void write.finally(() => { if (writes.get(scope) === write) writes.delete(scope); });
}

let identity: string | null = null;
let example: { text: string; scope: string; expires: number } | undefined;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function setVoiceOwner(owner: string | null) {
  if (identity === owner) return;
  if (identity) {
    androidCapture?.clearCapture?.();
    void iosCapture?.clear().catch(() => {});
  }
  identity = owner;
  example = undefined;
  for (const listener of listeners) listener();
}
function getIdentity() { return identity; }
function currentScope() {
  const { isHydrated, settings, syncStatus } = useFinanceStore.getState();
  return voiceScope(isHydrated, settings.hasCompletedOnboarding, syncStatus.isConfigured, identity, settings.syncOwnerId);
}
export function getActiveVoiceScope() {
  return currentScope();
}
export async function applyVoicePreferencesAfterOnboarding(patch: Partial<VoicePreferences>) {
  const scope = currentScope();
  if (!scope) return;
  load(scope);
  await pending.get(scope);
  const current = profiles.getState()[scope] ?? empty;
  const preferences = { ...current.preferences, ...patch };
  save(scope, { preferences, entries: preferences.history ? current.entries : [] });
  await writes.get(scope);
}
export async function clearVoiceHistoryForWipe() {
  const scope = currentScope();
  if (!scope) return;
  load(scope);
  await pending.get(scope);
  const profile = profiles.getState()[scope];
  if (!profile) return;
  save(scope, { ...profile, entries: [] });
  await writes.get(scope);
}
export function setVoiceExample(text: string) {
  const scope = currentScope();
  if (scope) example = { text, scope, expires: Date.now() + 30_000 };
}
export function consumeVoiceExample() {
  const item = example;
  example = undefined;
  if (item && item.scope === currentScope() && item.expires > Date.now()) return item.text;
  return undefined;
}
export function onQuickVoice(listener: () => void) {
  const subscription = Linking.addEventListener('url', ({ url }) => {
    if (isQuickVoiceLink(url)) listener();
  });
  return () => subscription.remove();
}

export function useVoicePreferences() {
  const { canUsePro } = useMembershipAccess();
  const access = useContext(VoiceAccess);
  const owner = useSyncExternalStore(subscribe, getIdentity, getIdentity);
  const scope = useFinanceStore(({ isHydrated, settings, syncStatus }) =>
    voiceScope(isHydrated, settings.hasCompletedOnboarding, syncStatus.isConfigured, owner, settings.syncOwnerId));
  const visibleScope = canUsePro && access.unlocked ? scope : null;
  const profile = profiles(state => visibleScope ? state[visibleScope] : undefined);
  useEffect(() => { if (visibleScope) load(visibleScope); }, [visibleScope]);
  const authorized = () => Boolean(canUseProMembership() && visibleScope && visibleScope === currentScope() && access.check() && AppState.currentState === 'active');
  function change(update: (current: Profile) => Profile) {
    if (!visibleScope || !authorized()) return;
    const current = profiles.getState()[visibleScope];
    if (current) save(visibleScope, update(current));
  }
  return {
    scope: visibleScope,
    ready: Boolean(profile),
    preferences: profile?.preferences ?? defaults,
    entries: profile?.entries ?? empty.entries,
    authorized,
    update: (patch: Partial<VoicePreferences>) => change(current => {
      const preferences = { ...current.preferences, ...patch };
      return { preferences, entries: preferences.history ? current.entries : [] };
    }),
    remember: (text: string) => {
      const clean = text.trim().slice(0, 90);
      if (!clean || !profile?.preferences.history) return;
      change(current => current.preferences.history
        ? { ...current, entries: [clean, ...current.entries.filter(entry => entry !== clean)].slice(0, 5) }
        : current);
    },
    clearHistory: () => change(current => ({ ...current, entries: [] })),
  };
}
