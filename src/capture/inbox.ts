import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';
import { generateId } from '@/utils/id';
import type { Transaction } from '@/types/domain';
import { resolveCaptureDollar, sameCapturePayment, sameCaptureReference, type CaptureDraft, type CaptureWalletUse, type DollarCurrency, type ResolvedSuggestion, type Suggestion } from './detect';

const empty = { enabled: false, skipDuplicates: true, items: [] as Suggestion[], wallets: {} as Record<string, string>, walletHistory: [] as CaptureWalletUse[], dollarCurrencies: {} as Record<string, DollarCurrency> };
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
  const inbox = stored ? JSON.parse(stored) as Pick<Inbox, 'enabled' | 'items'> & Partial<Pick<Inbox, 'dollarCurrencies' | 'skipDuplicates'>> : empty;
  return {
    enabled: inbox.enabled,
    skipDuplicates: inbox.skipDuplicates ?? true,
    items: inbox.items.filter(item => Date.now() - item.receivedAt < MAX_AGE),
    wallets: wallets ? JSON.parse(wallets) as Inbox['wallets'] : {},
    walletHistory: walletHistory ? JSON.parse(walletHistory) as CaptureWalletUse[] : [],
    dollarCurrencies: inbox.dollarCurrencies ?? {},
  };
}

export function changeInbox(scope: string, edit: (inbox: Inbox) => Inbox = inbox => inbox) {
  const task = (changes.get(scope) ?? Promise.resolve()).catch(() => {}).then(async () => {
    const inbox = await read(scope);
    const next = edit({ ...inbox, items: inbox.items.filter(item => Date.now() - item.receivedAt < MAX_AGE) });
    if (Platform.OS !== 'web') {
      if (!next.enabled && !next.items.length && !Object.keys(next.dollarCurrencies).length && next.skipDuplicates) await SecureStore.deleteItemAsync(key(scope), options);
      else await SecureStore.setItemAsync(key(scope), JSON.stringify({ enabled: next.enabled, skipDuplicates: next.skipDuplicates, items: next.items, dollarCurrencies: next.dollarCurrencies }), options);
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
    const dollarCurrencies = { ...inbox.dollarCurrencies };
    delete wallets[app];
    delete dollarCurrencies[app];
    return { ...inbox, wallets, dollarCurrencies, walletHistory: inbox.walletHistory.filter(use => use.sourceApp !== app) };
  });
}

export function clearCaptureDollar(scope: string, app: string) {
  return changeInbox(scope, inbox => {
    const dollarCurrencies = { ...inbox.dollarCurrencies };
    delete dollarCurrencies[app];
    return { ...inbox, dollarCurrencies };
  });
}

export function chooseCaptureDollar(scope: string, id: string, currency: DollarCurrency, remember: boolean, authorized: () => boolean) {
  return changeInbox(scope, inbox => {
    if (!inbox.enabled || !authorized()) throw new Error('Unlock Pochette to continue.');
    const item = inbox.items.find(entry => entry.id === id && (entry.status === 'pending' || entry.status === 'deferred'));
    const payment = item && resolveCaptureDollar(item, currency);
    if (!payment) throw new Error('This currency choice is no longer available.');
    const dollarCurrencies = remember && item?.sourceApp
      ? { ...inbox.dollarCurrencies, [item.sourceApp]: currency }
      : inbox.dollarCurrencies;
    return { ...inbox, dollarCurrencies, items: inbox.items.map(entry => {
      if (entry.id === id) return { ...entry, ...payment };
      if (!remember || !item?.sourceApp || entry.sourceApp !== item.sourceApp || (entry.status !== 'pending' && entry.status !== 'deferred')) return entry;
      const resolved = resolveCaptureDollar(entry, currency);
      return resolved ? { ...entry, ...resolved } : entry;
    }) };
  });
}

export function setCaptureSkipDuplicates(scope: string, skipDuplicates: boolean) {
  return changeInbox(scope, inbox => ({ ...inbox, skipDuplicates }));
}

export function saveCandidate(scope: string, candidate: CaptureDraft, deliveryId?: string, options?: { allowDuplicate?: boolean }) {
  return changeInbox(scope, inbox => {
    if (!inbox.enabled) throw new Error('Enable Smart Capture to import a receipt.');
    if (deliveryId && inbox.items.some(item => item.id === deliveryId)) return inbox;
    if (candidate.referenceHash && inbox.items.some(item => sameCaptureReference(item, candidate))) return inbox;
    if (inbox.skipDuplicates && !options?.allowDuplicate && inbox.items.some(item => sameCapturePayment(item, candidate))) {
      return inbox;
    }
    if (!canReceiveCapture(inbox.items)) {
      throw new Error('Review or dismiss a suggestion before importing another.');
    }
    const savedCurrency = candidate.sourceApp ? inbox.dollarCurrencies[candidate.sourceApp] : undefined;
    const draft = (savedCurrency && resolveCaptureDollar(candidate, savedCurrency)) || candidate;
    const item: Suggestion = { ...draft, id: deliveryId ?? generateId(), ledgerId: generateId(), status: 'pending' };
    const active = inbox.items.filter(entry => entry.status === 'pending' || entry.status === 'deferred');
    const history = inbox.items.filter(entry => !active.includes(entry));
    return { ...inbox, items: [item, ...active, ...history].slice(0, MAX_SUGGESTIONS) };
  });
}

export function setCaptureStatus(scope: string, id: string, status: Suggestion['status']) {
  return changeInbox(scope, inbox => ({ ...inbox, items: inbox.items.map(item => item.id === id ? { ...item, status } : item) }));
}

export function confirmCapture(scope: string, candidate: ResolvedSuggestion, saved: Transaction) {
  return changeInbox(scope, inbox => {
    const isSamePayment = candidate.sourceApp && candidate.currency === saved.currencyCode && candidate.direction === saved.type;
    const items = inbox.items.map(item => item.id === candidate.id ? { ...item, status: 'confirmed' as const } : item);
    if (!inbox.enabled || !isSamePayment || !candidate.sourceApp) return { ...inbox, items };
    const previous = inbox.walletHistory.filter(entry => entry.transactionId !== saved.id);
    const walletHistory = [{ sourceApp: candidate.sourceApp, transactionId: saved.id }, ...previous].slice(0, 12);
    return { ...inbox, items, walletHistory };
  });
}
