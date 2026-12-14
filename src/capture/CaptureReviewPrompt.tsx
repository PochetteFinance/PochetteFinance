import { useEffect, useState } from 'react';
import { AppState, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, useSegments, type Href } from 'expo-router';
import { X } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useKeyboardFrame } from '@/components/KeyboardAwareScrollView';
import { Text } from '@/components/Typography';
import { AssistantMark } from '@/components/AssistantMark';
import { Button } from '@/components/ui';
import { useFinanceStore } from '@/store/useFinanceStore';
import { getElevation, RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { formatMoney } from '@/utils/money';
import { useVoicePreferences } from '@/voice/preferences';
import { candidateMatches, possibleCrossSourceDuplicate, suggestFields } from './detect';
import { setCaptureStatus, useCaptureInbox } from './inbox';

export const captureInboxRoute = '/settings/smart-capture' as Href;
const reviewPath = '/transaction/new';

export function CaptureReviewPrompt() {
  const [segment, tab]: readonly string[] = useSegments();
  const { scope, authorized } = useVoicePreferences();
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [pausedScope, setPausedScope] = useState<string | null>(null);
  const hidden = useFinanceStore(state => state.settings.hideBalances);
  const keyboard = Boolean(useKeyboardFrame());

  useEffect(() => {
    const listener = AppState.addEventListener('change', state => {
      setAppActive(state === 'active');
      if (state === 'background') setPausedScope(null);
    });
    return () => listener.remove();
  }, []);

  if (!scope || pausedScope === scope || !appActive || hidden || keyboard || segment !== '(tabs)' || tab === 'add') return null;
  return <PendingCapturePrompt key={scope} scope={scope} authorized={authorized} pause={() => setPausedScope(scope)} />;
}

function PendingCapturePrompt({ scope, authorized, pause }: {
  scope: string;
  authorized: () => boolean;
  pause: () => void;
}) {
  const { colors, isDark, reducedMotion } = useTheme();
  const inbox = useCaptureInbox(state => state[scope]);
  const accounts = useFinanceStore(state => state.accounts);
  const categories = useFinanceStore(state => state.categories);
  const transactions = useFinanceStore(state => state.transactions);
  const item = inbox?.enabled ? inbox.items.find(entry =>
    (entry.source === 'notification' || entry.source.startsWith('ios-')) && entry.status === 'pending') : undefined;
  if (!item || !inbox) return null;

  const preferredWallet = item.sourceApp ? inbox.wallets[item.sourceApp] : undefined;
  const proposed = suggestFields(item, accounts, categories, transactions, preferredWallet, inbox.walletHistory);
  const wallet = accounts.find(entry => entry.id === proposed.accountId)?.name;
  const category = categories.find(entry => entry.id === (proposed.subcategoryId ?? proposed.categoryId))?.name;
  const duplicate = transactions.some(entry => candidateMatches(item, entry)) ||
    inbox.items.some(other => other.id !== item.id && other.status !== 'ignored' && possibleCrossSourceDuplicate(item, other));
  const incoming = item.direction === 'income';
  const title = item.kind === 'refund' ? 'Refund detected' : incoming ? 'Money received' : 'Payment detected';
  const openInbox = () => act('inbox');

  function act(next: 'review' | 'inbox' | 'later' | 'ignore') {
    if (!item || !authorized() || useFinanceStore.getState().settings.hideBalances) return;
    pause();
    if (next === 'review') {
      router.navigate({ pathname: reviewPath, params: { capture: item.id } } as Href);
    } else if (next === 'inbox') {
      router.navigate(captureInboxRoute);
    } else {
      void setCaptureStatus(scope, item.id, next === 'later' ? 'deferred' : 'ignored').catch(() => {});
    }
  }

  return (
    <Modal transparent visible statusBarTranslucent navigationBarTranslucent
      animationType={reducedMotion ? 'none' : 'fade'} onRequestClose={openInbox}>
      <SafeAreaView style={[styles.overlay, { backgroundColor: colors.scrim }]}>
        <Pressable style={StyleSheet.absoluteFill} accessible={false} onPress={openInbox} />
        <View accessibilityViewIsModal style={[styles.popup, getElevation(3, isDark),
          { backgroundColor: colors.surface, borderColor: colors.border }]}>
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
              <Text style={[TYPOGRAPHY.display, { color: colors.textPrimary }]}>{formatMoney(item.amountMinor, item.currency)}</Text>
              {!!item.merchant && <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textSecondary }]}>{item.merchant}</Text>}
            </View>
            <View style={[styles.details, { borderTopColor: colors.border }]}>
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
            </View>
            {duplicate && <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
              Review this possible duplicate before saving.
            </Text>}
            <View style={styles.footer}>
              <Button title="Review transaction" onPress={() => act('review')} />
              <View style={styles.actions}>
                <Button title="Later" variant="ghost" onPress={() => act('later')} />
                <Button title="Ignore" variant="ghost" onPress={() => act('ignore')} />
              </View>
            </View>
          </ScrollView>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SPACING.xl },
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
