import React, { useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { AssistantMark } from '@/components/AssistantMark';
import { Text, TextInput } from '@/components/Typography';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  ArrowUp,
  FileSearch,
  SquarePen,
  ArrowUpRight,
  Mic,
  Square,
  ShieldCheck,
} from 'lucide-react-native';
import { RADII, SPACING, TYPOGRAPHY, useTheme, getElevation } from '@/theme';
import { useResponsive, safeGoBack } from '@/hooks/useResponsive';
import { ResponsiveHeader } from '@/components/web/DesktopPage';
import { useFinanceStore } from '@/store/useFinanceStore';
import type { AssistantMessage } from '@/types/analytics';
import {
  BottomSheet,
  Button,
  Card,
  Divider,
  TransactionRow,
} from '@/components/ui';
import {
  askFinancialAssistant,
  isCloudAiConfigured,
  SUGGESTED_ASSISTANT_PROMPTS,
} from '@/services/ai/assistant';
import { useDictation } from '@/components/useDictation';
import { generateId } from '@/utils/id';
import { haptics } from '@/utils/haptics';

export default function AssistantScreen() {
  const { colors, reducedMotion, isDark } = useTheme();
  const { isDesktop } = useResponsive();
  const router = useRouter();

  const accounts = useFinanceStore((s) => s.accounts);
  const categories = useFinanceStore((s) => s.categories);
  const transactions = useFinanceStore((s) => s.transactions);
  const budgets = useFinanceStore((s) => s.budgets);
  const recurringRules = useFinanceStore((s) => s.recurringRules);
  const savingsGoals = useFinanceStore((s) => s.savingsGoals);
  const vehicles = useFinanceStore((s) => s.vehicles);
  const exchangeRates = useFinanceStore((s) => s.exchangeRates);
  const goalContributions = useFinanceStore(s => s.goalContributions);
  const recurringOccurrences = useFinanceStore(s => s.recurringOccurrences);
  const signedIn = useFinanceStore(s => Boolean(s.syncStatus.userEmail));
  const settings = useFinanceStore((s) => s.settings);
  const updateSettings = useFinanceStore((s) => s.updateSettings);

  const cloudConfigured = isCloudAiConfigured(settings.aiProviderEndpoint);
  const cloudActive = cloudConfigured && settings.aiConsentGranted;

  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [input, setInput] = useState('');
  const voice = useDictation(input, setInput);
  const [thinking, setThinking] = useState(false);

  const [consentSheetOpen, setConsentSheetOpen] = useState(false);
  const [supportingIds, setSupportingIds] = useState<string[] | null>(null);

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const supportingTransactions = useMemo(() => {
    if (!supportingIds) return [];
    const idSet = new Set(supportingIds);
    return transactions
      .filter((t) => !t.deletedAt && idSet.has(t.id))
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  }, [supportingIds, transactions]);

  const sendQuestion = async (rawQuestion: string) => {
    const question = rawQuestion.trim();
    if (!question || thinking || voice.listening) return;

    haptics.light();
    const userMsg: AssistantMessage = {
      id: generateId(),
      role: 'user',
      content: question,
      source: cloudActive ? 'cloud_ai' : 'offline_engine',
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setThinking(true);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);

    try {
      const reply = await askFinancialAssistant({
        question,
        ctx: {
          accounts,
          goalContributions,
          recurringOccurrences,
          categories,
          transactions,
          budgets,
          recurringRules,
          savingsGoals,
          vehicles,
          exchangeRates,
          baseCurrency: settings.baseCurrency,
        },
        consentGranted: settings.aiConsentGranted,
        ledgerConsentGranted: settings.aiLedgerConsentGranted,
        customEndpoint: settings.aiProviderEndpoint,
      });
      setMessages((prev) => [...prev, reply]);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    } finally {
      setThinking(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      {/* Header */}
      {isDesktop ? (
        <ResponsiveHeader
          title="Ask Pochette"
          subtitle={cloudActive && signedIn ? 'Cloud AI' : 'On-device private assistant'}
          hideBackOnDesktop
          maxWidth={860}
          right={(
            <Pressable
              onPress={() => {
                haptics.selection();
                setConsentSheetOpen(true);
              }}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="AI Privacy Settings"
              style={[styles.headerBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <ShieldCheck size={18} color={cloudActive ? colors.accent : colors.textSecondary} />
            </Pressable>
          )}
        />
      ) : (
        <View style={[styles.navBar, { borderBottomColor: colors.hairline }]}>
          <Pressable
            onPress={() => safeGoBack('/(tabs)')}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={[styles.headerBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <ArrowLeft size={18} color={colors.textPrimary} strokeWidth={2} />
          </Pressable>
          <View style={styles.headerCenter}>
            <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Pochette</Text>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
              {cloudActive && signedIn ? 'Cloud AI' : 'On device'}
            </Text>
          </View>
          <Pressable
            onPress={() => {
              haptics.selection();
              setConsentSheetOpen(true);
            }}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="AI Privacy Settings"
            style={[styles.headerBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <ShieldCheck size={18} color={cloudActive ? colors.accent : colors.textSecondary} />
          </Pressable>
        </View>
      )}

      <KeyboardAvoidingView
        style={[
          styles.flex,
          isDesktop && {
            width: '100%',
            maxWidth: 860,
            alignSelf: 'center',
          },
        ]}
        behavior={Platform.OS === 'web' ? undefined : 'padding'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 4 : 0}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[styles.chatContent, !messages.length && styles.intro]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {messages.length === 0 && (
            <Animated.View entering={reducedMotion ? undefined : FadeInDown.duration(300)} style={styles.starter}>
              <AssistantMark size={54} />
              <Text style={[TYPOGRAPHY.title1, { textAlign: 'center', color: colors.textPrimary, fontSize: 25, lineHeight: 33 }]}>
                {voice.listening ? 'Listening…' : 'How can I help?'}
              </Text>
              {voice.listening && <Text style={[TYPOGRAPHY.body, styles.introText, { color: colors.textSecondary }]}>
                {input || 'Tap stop to review your question.'}
              </Text>}
            </Animated.View>
          )}

          {/* Message Stream */}
          <View style={styles.messagesList}>
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              const supportCount = msg.supportingTransactionIds?.length ?? 0;

              return (
                <Animated.View
                  entering={reducedMotion ? undefined : FadeInDown.duration(200)}
                  key={msg.id}
                  style={[
                    styles.bubbleWrap,
                    isUser ? styles.bubbleWrapUser : styles.bubbleWrapAssistant,
                  ]}
                >
                  <View
                    style={[
                      styles.bubble,
                      isUser
                        ? { backgroundColor: colors.hairline }
                        : { paddingHorizontal: 2, paddingVertical: 8, maxWidth: '100%' },
                    ]}
                  >
                    {!isUser ? (
                      <View style={styles.bubbleHeader}>
                        <AssistantMark size={21} />
                        <Text style={[TYPOGRAPHY.callout, { color: colors.textSecondary }]}>
                          {msg.source === 'cloud_ai' ? 'Pochette · Cloud AI' : 'Pochette'}
                        </Text>
                      </View>
                    ) : null}

                    <Text
                      style={[
                        TYPOGRAPHY.body,
                        {
                          color: colors.textPrimary,
                          lineHeight: 24,
                          fontVariant: ['tabular-nums'],
                        },
                      ]}
                    >
                      {msg.content}
                    </Text>

                    {msg.disclaimer ? (
                      <Text
                        style={[
                          TYPOGRAPHY.caption,
                          { color: colors.textTertiary, marginTop: SPACING.xs },
                        ]}
                      >
                        {msg.disclaimer}
                      </Text>
                    ) : null}

                    {!isUser && supportCount > 0 ? (
                      <Pressable
                        onPress={() => {
                          haptics.selection();
                          setSupportingIds(msg.supportingTransactionIds ?? []);
                        }}
                        style={[
                          styles.supportBtn,
                          { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                        ]}
                      >
                        <FileSearch size={14} color={colors.accent} />
                        <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontVariant: ['tabular-nums'] }]}>
                          View {supportCount} {supportCount === 1 ? 'transaction' : 'transactions'}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                </Animated.View>
              );
            })}

            {thinking ? (
              <View style={[styles.bubbleWrap, styles.bubbleWrapAssistant]}>
                <View style={[styles.bubble, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 }]}>
                  <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                    Checking your transactions…
                  </Text>
                </View>
              </View>
            ) : null}
          </View>
        </ScrollView>

        {!messages.length && !voice.listening && (
          <ScrollView horizontal style={{ flexGrow: 0 }} showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.prompts} keyboardShouldPersistTaps="handled">
            {SUGGESTED_ASSISTANT_PROMPTS.map(prompt => (
              <Pressable key={prompt} onPress={() => sendQuestion(prompt)}
                accessibilityRole="button" style={({ pressed }) => [styles.promptChip, {
                  borderColor: colors.border, backgroundColor: pressed ? colors.accentSoft : colors.surface,
                }]}>
                <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>{prompt}</Text>
                <ArrowUpRight size={15} color={colors.textSecondary} />
              </Pressable>
            ))}
          </ScrollView>
        )}

        {/* Composer */}
        <View style={[styles.composerBar, { backgroundColor: colors.background, borderTopColor: colors.hairline }]}>

          <View style={[styles.inputBox, messages.length > 0 && { paddingLeft: 6 }, getElevation(1, isDark), { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {messages.length > 0 && (
              <Pressable accessibilityRole="button" accessibilityLabel="New chat" disabled={thinking || voice.listening}
                style={styles.sendBtn} onPress={() => { setMessages([]); setInput(''); }}>
                <SquarePen size={19} color={colors.textSecondary} />
              </Pressable>
            )}
            <TextInput
              editable={!voice.listening}
              value={input}
              onChangeText={setInput}
              placeholder="Ask Pochette"
              multiline
              numberOfLines={1}
              submitBehavior="submit"
              placeholderTextColor={colors.textTertiary}
              style={[styles.textInput, TYPOGRAPHY.body, { color: colors.textPrimary }]}
              onSubmitEditing={() => sendQuestion(input)}
              onKeyPress={(e) => {
                if (Platform.OS === 'web' && e.nativeEvent.key === 'Enter' && !(e as unknown as { shiftKey?: boolean }).shiftKey) {
                  e.preventDefault();
                  void sendQuestion(input);
                }
              }}
              returnKeyType="send"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={voice.listening ? 'Stop dictation' : 'Dictate question'}
              onPress={voice.toggle}
              disabled={thinking}
              style={[styles.sendBtn, { backgroundColor: voice.listening ? colors.expense : colors.surface }]}
            >
              {voice.listening ? <Square size={15} color="white" fill="white" /> : <Mic size={22} color={colors.textPrimary} />}
            </Pressable>
            <Pressable
              onPress={() => sendQuestion(input)}
              disabled={!input.trim() || thinking || voice.listening}
              accessibilityRole="button"
              accessibilityLabel="Send question"
              style={[
                styles.sendBtn,
                {
                  backgroundColor: input.trim() && !thinking && !voice.listening ? colors.textPrimary : colors.hairline,
                },
              ]}
            >
              <ArrowUp
                size={18}
                color={input.trim() && !thinking && !voice.listening ? colors.textInverse : colors.textTertiary}
                strokeWidth={2.2}
              />
            </Pressable>
          </View>
          <Text accessibilityLiveRegion="polite" style={[TYPOGRAPHY.caption, { textAlign: 'center', color: voice.error ? colors.expense : colors.textTertiary, marginTop: 10 }]}>
            {voice.error || (voice.listening ? 'Listening… Tap stop to review.' : 'Voice input may use your speech provider.')}
          </Text>
        </View>
      </KeyboardAvoidingView>

      {/* AI Privacy Consent BottomSheet */}
      <BottomSheet
        visible={consentSheetOpen}
        onClose={() => setConsentSheetOpen(false)}
        title="AI Assistant Privacy"
        subtitle="Choose how Pochette answers your questions."
        footer={
          cloudConfigured ? (
            <Button
              title={settings.aiLedgerConsentGranted ? 'Use offline answers' : 'Enable cloud AI with ledger access'}
              variant={settings.aiConsentGranted ? 'secondary' : 'primary'}
              onPress={async () => {
                haptics.selection();
                const enabled = !settings.aiLedgerConsentGranted;
                await updateSettings({ aiConsentGranted: enabled, aiLedgerConsentGranted: enabled });
                setConsentSheetOpen(false);
              }}
              fullWidth
            />
          ) : (
            <Button title="Close" variant="secondary" onPress={() => setConsentSheetOpen(false)} fullWidth />
          )
        }
      >
        <View style={styles.consentBody}>
          <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary, lineHeight: 22 }]}>
            Offline answers use your ledger on this device. Dictation may send audio to your speech provider.
            {'\n\n'}With ledger access enabled, your question and financial history, including merchant names and amounts, are shared with the configured AI provider. Pochette omits private notes and credentials. Custom proxies receive the summary only.
            {'\n\n'}The assistant can answer questions about your data. Only you can change the ledger.
          </Text>
          {!cloudConfigured ? (
            <Card padding="sm" style={{ backgroundColor: colors.surfaceSubtle }}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                Cloud AI isn’t configured. Pochette calculates answers on this device.
              </Text>
            </Card>
          ) : null}
        </View>
      </BottomSheet>

      {/* Supporting Transactions Drawer */}
      <BottomSheet
        visible={supportingIds !== null}
        onClose={() => setSupportingIds(null)}
        title="Supporting Transactions"
        subtitle={`${supportingTransactions.length} real ledger entries backing this answer`}
      >
        <Card padding="none">
          {supportingTransactions.map((tx, idx) => (
            <React.Fragment key={tx.id}>
              <TransactionRow
                transaction={tx}
                category={tx.categoryId ? categoryMap.get(tx.categoryId) : null}
                account={accountMap.get(tx.accountId)}
                toAccount={tx.toAccountId ? accountMap.get(tx.toAccountId) : null}
                baseCurrency={settings.baseCurrency}
                masked={settings.hideBalances}
                onPress={() => {
                  setSupportingIds(null);
                  router.push(`/transaction/${tx.id}` as never);
                }}
              />
              {idx < supportingTransactions.length - 1 && <Divider inset={64} />}
            </React.Fragment>
          ))}
        </Card>
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    height: 58,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: { alignItems: 'center' },
  chatContent: { padding: SPACING.md, paddingBottom: SPACING.lg, gap: SPACING.md },
  intro: { flexGrow: 1, justifyContent: 'center' },
  starter: { alignItems: 'center', gap: 10, maxWidth: 440, alignSelf: 'center', width: '100%' },
  introText: { maxWidth: 310, textAlign: 'center' },
  prompts: { gap: 8, alignItems: 'center', paddingHorizontal: SPACING.md, paddingVertical: 5 },
  promptChip: {
    flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 22, borderWidth: 1,
    paddingHorizontal: 14, minHeight: 44,
  },
  messagesList: { gap: SPACING.lg },
  bubbleWrap: { flexDirection: 'row' },
  bubbleWrapUser: { justifyContent: 'flex-end' },
  bubbleWrapAssistant: { justifyContent: 'flex-start' },
  bubble: {
    maxWidth: '88%',
    borderRadius: RADII.lg,
    padding: SPACING.md,
  },
  bubbleHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 9 },
  supportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: SPACING.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADII.sm,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  composerBar: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 29,
    borderWidth: 1,
    paddingLeft: SPACING.md,
    paddingRight: 6,
    minHeight: 58,
    gap: 2,
  },
  textInput: {
    flex: 1,
    minWidth: 0,
    maxHeight: 105,
    textAlignVertical: 'center',
    paddingVertical: 10,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none', resize: 'none', fieldSizing: 'content' } as object) : {}),
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  consentBody: { gap: SPACING.md, paddingBottom: SPACING.sm },
});
