import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { AppState, Keyboard, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ZoomIn } from 'react-native-reanimated';
import { useGlobalSearchParams, useSegments, type Href } from 'expo-router';
import { openScreen } from '@/utils/openScreen';
import { X } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useKeyboardFrame } from '@/components/KeyboardAwareScrollView';
import { Text } from '@/components/Typography';
import { AssistantMark } from '@/components/AssistantMark';
import { Button } from '@/components/ui';
import { useFinanceStore } from '@/store/useFinanceStore';
import { getElevation, RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { useVoicePreferences } from '@/voice/preferences';
import { candidateMatches, formatCaptureAmount, hasCaptureCurrency, possibleCrossSourceDuplicate, suggestFields } from './detect';
import { findMatchingRecurringRule, detectNewSubscriptionSuggestion } from '@/utils/recurringMatch';
import { toDateKey } from '@/utils/date';
import { setCaptureStatus, useCaptureInbox } from './inbox';
import { CaptureCurrencyChoice } from './CaptureCurrencyChoice';

export const captureInboxRoute = '/settings/smart-capture' as Href;
const reviewPath = '/transaction/new';
const isAppActive = () => AppState.currentState === 'active';
const emptyReceiptIds: ReadonlySet<string> = new Set();

export function CaptureReviewPrompt() {
  const [segment, tab]: readonly string[] = useSegments();
  const { captureReview } = useGlobalSearchParams<{ captureReview?: string }>();
  const { scope, authorized } = useVoicePreferences();
  const [paused, setPaused] = useState<{ scope: string; request?: string; ids: ReadonlySet<string> }>();
  const hidden = useFinanceStore(state => state.settings.hideBalances);
  const keyboard = Boolean(useKeyboardFrame());

  const subscribeToAppState = useCallback((notify: () => void) => {
    const listener = AppState.addEventListener('change', state => {
      if (state === 'background') setPaused(undefined);
      notify();
    });
    return () => listener.remove();
  }, []);
  const appActive = useSyncExternalStore(subscribeToAppState, isAppActive);

  useEffect(() => {
    if (captureReview) Keyboard.dismiss();
  }, [captureReview]);

  // Let captures arrive during setup, too.
  const canShowHere = (segment === '(tabs)' && tab !== 'add') ||
    (segment === 'settings' && tab === 'smart-capture');
  if (!scope || !appActive || hidden || keyboard || !canShowHere || !authorized()) return null;
  return <PendingCapturePrompt key={scope} scope={scope} authorized={authorized}
    pausedIds={paused?.scope === scope && (!captureReview || paused.request === captureReview) ? paused.ids : emptyReceiptIds}
    pause={(ids) => setPaused(previous => ({
      scope, request: captureReview,
      ids: new Set([...(previous?.scope === scope && previous.request === captureReview ? previous.ids : []), ...ids]),
    }))} />;
}

function PendingCapturePrompt({ scope, authorized, pausedIds, pause }: {
  scope: string;
  authorized: () => boolean;
  pausedIds: ReadonlySet<string>;
  pause: (ids: string[]) => void;
}) {
  const { colors, isDark, reducedMotion } = useTheme();
  const inbox = useCaptureInbox(state => state[scope]);
  const accounts = useFinanceStore(state => state.accounts);
  const categories = useFinanceStore(state => state.categories);
  const transactions = useFinanceStore(state => state.transactions);
  const recurringRules = useFinanceStore(state => state.recurringRules);
  const recurringOccurrences = useFinanceStore(state => state.recurringOccurrences);
  const pending = inbox?.enabled ? inbox.items.filter(entry =>
    (entry.source === 'notification' || entry.source.startsWith('ios-')) && entry.status === 'pending') : [];
  const item = pending.find(entry => !pausedIds.has(entry.id));
  if (!item || !inbox) return null;

  const preferredWallet = item.sourceApp ? inbox.wallets[item.sourceApp] : undefined;
  const resolved = hasCaptureCurrency(item);
  const proposed = resolved ? suggestFields(item, accounts, categories, transactions, preferredWallet, inbox.walletHistory) : undefined;
  const wallet = accounts.find(entry => entry.id === proposed?.accountId)?.name;
  const category = categories.find(entry => entry.id === (proposed?.subcategoryId ?? proposed?.categoryId))?.name;
  const captureDateKey = toDateKey(new Date(item.receivedAt));
  const matchedRecurring = resolved && item.kind !== 'refund'
    ? findMatchingRecurringRule({
        rules: recurringRules,
        occurrences: recurringOccurrences,
        txType: item.direction === 'income' ? 'income' : 'expense',
        merchant: item.merchant ?? '',
        amountMinor: item.amountMinor,
        currencyCode: item.currency,
        dateKey: captureDateKey,
      })
    : null;
  const suggestedSubscription = !matchedRecurring && resolved && item.kind !== 'refund'
    ? detectNewSubscriptionSuggestion({
        merchant: item.merchant ?? '',
        categoryId: proposed?.categoryId,
        txType: item.direction === 'income' ? 'income' : 'expense',
        existingRules: recurringRules,
      })
    : null;
  const duplicate = transactions.some(entry => candidateMatches(item, entry)) ||
    inbox.items.some(other => other.id !== item.id && other.status !== 'ignored' && possibleCrossSourceDuplicate(item, other));
  const incoming = item.direction === 'income';
  const title = item.kind === 'refund' ? 'Refund detected' : incoming ? 'Money received' : 'Payment detected';
  const openInbox = () => act('inbox');
  const mayReview = () => authorized() && !useFinanceStore.getState().settings.hideBalances;

  function act(next: 'review' | 'inbox' | 'later' | 'ignore') {
    if (!item || !mayReview()) return;
    // Mark prompted receipts as deferred so they stay in the Smart Capture inbox
    // without re-popping every time the app is reopened. Only brand-new captures auto-prompt.
    pause(next === 'inbox' ? pending.map(entry => entry.id) : [item.id]);
    if (next === 'review') {
      void setCaptureStatus(scope, item.id, 'deferred').catch(() => {});
      openScreen({ pathname: reviewPath, params: { capture: item.id } } as Href);
    } else if (next === 'inbox') {
      for (const entry of pending) {
        void setCaptureStatus(scope, entry.id, 'deferred').catch(() => {});
      }
      openScreen(captureInboxRoute);
    } else {
      void setCaptureStatus(scope, item.id, next === 'later' ? 'deferred' : 'ignored').catch(() => {});
    }
  }

  return (
    <Modal transparent visible statusBarTranslucent navigationBarTranslucent
      animationType="none" onRequestClose={openInbox}>
      <SafeAreaView style={styles.overlay}>
        <Animated.View
          entering={reducedMotion ? undefined : FadeIn.duration(180)}
          exiting={reducedMotion ? undefined : FadeOut.duration(140)}
          style={[styles.backdrop, { backgroundColor: colors.scrim }]}
        >
          <Pressable style={StyleSheet.absoluteFill} accessible={false} onPress={openInbox} />
        </Animated.View>
        <Animated.View
          entering={reducedMotion ? undefined : ZoomIn.duration(200)}
          exiting={reducedMotion ? undefined : FadeOut.duration(130)}
          accessibilityViewIsModal
          style={[styles.popup, getElevation(3, isDark),
            { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <ScrollView bounces={false} style={styles.scroll} contentContainerStyle={styles.content}>
            <View style={styles.header}>
              <View style={[styles.mark, { backgroundColor: colors.surfaceSubtle }]} importantForAccessibility="no-hide-descendants">
                <AssistantMark size={20} />
              </View>
              <Text accessibilityRole="header" style={[styles.headerTitle, TYPOGRAPHY.title2, { color: colors.textPrimary }]}>
                {title}
              </Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close and open Smart Capture inbox" onPress={openInbox}
                style={({ pressed }) => [styles.close, pressed && { backgroundColor: colors.surfacePressed }]}>
                <X size={18} color={colors.textSecondary} />
              </Pressable>
            </View>
            <View style={styles.amountGroup}>
              <Text style={[TYPOGRAPHY.display, { color: colors.textPrimary }]}>{formatCaptureAmount(item)}</Text>
              {resolved && <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>{item.currency}</Text>}
              {!!item.merchant && <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textSecondary }]}>{item.merchant}</Text>}
            </View>
            {resolved ? <View style={[styles.details, { borderTopColor: colors.border }]}>
              <View style={styles.detailRow}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Wallet</Text>
                <Text style={[styles.detailValue, TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                  {wallet ?? 'Choose on review'}
                </Text>
              </View>
              {!!category && <View style={styles.detailRow}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Category</Text>
                <Text style={[styles.detailValue, TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>{category}</Text>
              </View>}
              {matchedRecurring ? (
                <View style={styles.detailRow}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.accent }]}>Recurring match</Text>
                  <Text style={[styles.detailValue, TYPOGRAPHY.bodyMedium, { color: colors.accent, fontWeight: '600' }]}>
                    {matchedRecurring.rule.title} ({matchedRecurring.dueLabel})
                  </Text>
                </View>
              ) : suggestedSubscription ? (
                <View style={styles.detailRow}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.accent }]}>Subscription</Text>
                  <Text style={[styles.detailValue, TYPOGRAPHY.bodyMedium, { color: colors.accent, fontWeight: '600' }]}>
                    Track {suggestedSubscription.brandLabel} ({suggestedSubscription.suggestedFrequency})
                  </Text>
                </View>
              ) : null}
            </View> : <CaptureCurrencyChoice key={item.id} item={item} scope={scope} authorized={mayReview} />}
            {duplicate && <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
              Review this possible duplicate before saving.
            </Text>}
            <View style={styles.footer}>
              {resolved && <Button title="Review transaction" onPress={() => act('review')} />}
              <View style={styles.actions}>
                <Button title="Later" variant="ghost" onPress={() => act('later')} />
                <Button title="Ignore" variant="ghost" onPress={() => act('ignore')} />
              </View>
            </View>
          </ScrollView>
        </Animated.View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SPACING.xl },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  popup: { width: '100%', maxWidth: 384, maxHeight: '90%', borderRadius: RADII.xl, borderWidth: StyleSheet.hairlineWidth },
  scroll: { flexGrow: 0 },
  content: { padding: SPACING.lg, gap: SPACING.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  headerTitle: { flex: 1 },
  mark: { width: 36, height: 36, borderRadius: RADII.sm, alignItems: 'center', justifyContent: 'center' },
  close: { width: 44, height: 44, borderRadius: RADII.pill, alignItems: 'center', justifyContent: 'center' },
  amountGroup: { gap: SPACING.xxs },
  details: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: SPACING.sm, gap: SPACING.xs },
  detailRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: SPACING.md },
  detailValue: { flexShrink: 1, textAlign: 'right' },
  footer: { gap: SPACING.xxs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: SPACING.md },
});
