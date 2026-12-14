import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';
import { generateId } from '@/utils/id';
import type { Candidate, Suggestion } from './detect';

const empty = { enabled: false, items: [] as Suggestion[] };
type Inbox = typeof empty;
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const key = (scope: string) => 'pochette.capture.' + scope;
const MAX_SUGGESTIONS = 5;
const MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const changes = new Map<string, Promise<unknown>>();
const reviews = new Set<string>();
export const useCaptureInbox = create<Record<string, Inbox>>(() => ({}));

export function acquireCaptureReview(id: string) {
  if (reviews.has(id)) return false;
  reviews.add(id);
  return true;
}

export function releaseCaptureReview(id: string) { reviews.delete(id); }

async function read(scope: string): Promise<Inbox> {
  const current = useCaptureInbox.getState()[scope];
  if (current) return current;
  const stored = Platform.OS === 'web' ? null : await SecureStore.getItemAsync(key(scope), options);
  const inbox = stored ? JSON.parse(stored) as Inbox : empty;
  return { enabled: inbox.enabled, items: inbox.items.filter(item => Date.now() - item.receivedAt < MAX_AGE) };
}

export function changeInbox(scope: string, edit: (inbox: Inbox) => Inbox = inbox => inbox) {
  const task = (changes.get(scope) ?? Promise.resolve()).catch(() => {}).then(async () => {
    const inbox = await read(scope);
    const next = edit({ ...inbox, items: inbox.items.filter(item => Date.now() - item.receivedAt < MAX_AGE) });
    if (Platform.OS !== 'web') {
      if (!next.enabled && !next.items.length) await SecureStore.deleteItemAsync(key(scope), options);
      else await SecureStore.setItemAsync(key(scope), JSON.stringify(next), options);
    }
    useCaptureInbox.setState({ [scope]: next });
    return next;
  });
  changes.set(scope, task);
  void task.finally(() => { if (changes.get(scope) === task) changes.delete(scope); }).catch(() => {});
  return task;
}

export function saveCandidate(scope: string, candidate: Candidate, deliveryId?: string) {
  return changeInbox(scope, inbox => {
    if (!inbox.enabled) throw new Error('Enable Smart Capture to import a receipt.');
    if (deliveryId && inbox.items.some(item => item.id === deliveryId)) return inbox;
    if (inbox.items.filter(item => item.status === 'pending' || item.status === 'deferred').length >= MAX_SUGGESTIONS) {
      throw new Error('Review or dismiss a suggestion before importing another.');
    }
    const item: Suggestion = { ...candidate, id: deliveryId ?? generateId(), ledgerId: generateId(), status: 'pending' };
    const active = inbox.items.filter(entry => entry.status === 'pending' || entry.status === 'deferred');
    const history = inbox.items.filter(entry => !active.includes(entry));
    return { ...inbox, items: [item, ...active, ...history].slice(0, MAX_SUGGESTIONS) };
  });
}

export function setCaptureStatus(scope: string, id: string, status: Suggestion['status']) {
  return changeInbox(scope, inbox => ({ ...inbox, items: inbox.items.map(item => item.id === id ? { ...item, status } : item) }));
}
