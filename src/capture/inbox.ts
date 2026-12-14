import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';
import { generateId } from '@/utils/id';
import type { Transaction } from '@/types/domain';
import { sameCaptureReference, type Candidate, type CaptureWalletUse, type Suggestion } from './detect';

const empty = { enabled: false, items: [] as Suggestion[], wallets: {} as Record<string, string>, walletHistory: [] as CaptureWalletUse[] };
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
  if (Platform.OS === 'web') return empty;
  const [stored, wallets, walletHistory] = await Promise.all([
    SecureStore.getItemAsync(key(scope), options),
    SecureStore.getItemAsync(key(scope) + '.wallets', options),
    SecureStore.getItemAsync(key(scope) + '.wallet-history', options),
  ]);
  const inbox = stored ? JSON.parse(stored) as Pick<Inbox, 'enabled' | 'items'> : empty;
  return {
    enabled: inbox.enabled,
    items: inbox.items.filter(item => Date.now() - item.receivedAt < MAX_AGE),
    wallets: wallets ? JSON.parse(wallets) as Inbox['wallets'] : {},
    walletHistory: walletHistory ? JSON.parse(walletHistory) as CaptureWalletUse[] : [],
  };
}

export function changeInbox(scope: string, edit: (inbox: Inbox) => Inbox = inbox => inbox) {
  const task = (changes.get(scope) ?? Promise.resolve()).catch(() => {}).then(async () => {
    const inbox = await read(scope);
    const next = edit({ ...inbox, items: inbox.items.filter(item => Date.now() - item.receivedAt < MAX_AGE) });
    if (Platform.OS !== 'web') {
      if (!next.enabled && !next.items.length) await SecureStore.deleteItemAsync(key(scope), options);
      else await SecureStore.setItemAsync(key(scope), JSON.stringify({ enabled: next.enabled, items: next.items }), options);
      if (next.wallets !== inbox.wallets) {
        if (Object.keys(next.wallets).length) {
          await SecureStore.setItemAsync(key(scope) + '.wallets', JSON.stringify(next.wallets), options);
        } else await SecureStore.deleteItemAsync(key(scope) + '.wallets', options);
      }
      if (next.walletHistory !== inbox.walletHistory) {
        const historyKey = key(scope) + '.wallet-history';
        if (next.walletHistory.length) await SecureStore.setItemAsync(historyKey, JSON.stringify(next.walletHistory), options);
        else await SecureStore.deleteItemAsync(historyKey, options);
      }
    }
    useCaptureInbox.setState({ [scope]: next });
    return next;
  });
  changes.set(scope, task);
  void task.finally(() => { if (changes.get(scope) === task) changes.delete(scope); }).catch(() => {});
  return task;
}

export const canReceiveCapture = (items: Suggestion[]) =>
  items.filter(item => Date.now() - item.receivedAt < MAX_AGE && (item.status === 'pending' || item.status === 'deferred')).length < MAX_SUGGESTIONS;

export function setCaptureWallet(scope: string, app: string, wallet?: string) {
  return changeInbox(scope, inbox => {
    const wallets = { ...inbox.wallets };
    if (wallet) wallets[app] = wallet;
    else delete wallets[app];
    return { ...inbox, wallets };
  });
}

export function forgetCaptureApp(scope: string, app: string) {
  return changeInbox(scope, inbox => {
    const wallets = { ...inbox.wallets };
    delete wallets[app];
    return { ...inbox, wallets, walletHistory: inbox.walletHistory.filter(use => use.sourceApp !== app) };
  });
}

export function saveCandidate(scope: string, candidate: Candidate, deliveryId?: string) {
  return changeInbox(scope, inbox => {
    if (!inbox.enabled) throw new Error('Enable Smart Capture to import a receipt.');
    if (deliveryId && inbox.items.some(item => item.id === deliveryId)) return inbox;
    if (candidate.referenceHash && inbox.items.some(item => sameCaptureReference(item, candidate))) return inbox;
    if (!canReceiveCapture(inbox.items)) {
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

export function confirmCapture(scope: string, candidate: Suggestion, saved: Transaction) {
  return changeInbox(scope, inbox => {
    const isSamePayment = candidate.sourceApp && candidate.currency === saved.currencyCode && candidate.direction === saved.type;
    const items = inbox.items.map(item => item.id === candidate.id ? { ...item, status: 'confirmed' as const } : item);
    if (!inbox.enabled || !isSamePayment || !candidate.sourceApp) return { ...inbox, items };
    const previous = inbox.walletHistory.filter(entry => entry.transactionId !== saved.id);
    const walletHistory = [{ sourceApp: candidate.sourceApp, transactionId: saved.id }, ...previous].slice(0, 12);
    return { ...inbox, items, walletHistory };
  });
}
