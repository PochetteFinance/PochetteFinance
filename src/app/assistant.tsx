import React, { useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  ArrowUp,
  Cloud,
  Cpu,
  FileSearch,
  Lock,
  ShieldCheck,
  Sparkles,
} from 'lucide-react-native';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { useFinanceStore } from '@/store/useFinanceStore';
import type { AssistantMessage } from '@/types/analytics';
import {
  Badge,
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
import { generateId } from '@/utils/id';
import { haptics } from '@/utils/haptics';

export default function AssistantScreen() {
  const { colors } = useTheme();
  const router = useRouter();

  const accounts = useFinanceStore((s) => s.accounts);
  const categories = useFinanceStore((s) => s.categories);
  const transactions = useFinanceStore((s) => s.transactions);
  const budgets = useFinanceStore((s) => s.budgets);
  const recurringRules = useFinanceStore((s) => s.recurringRules);
  const savingsGoals = useFinanceStore((s) => s.savingsGoals);
  const vehicles = useFinanceStore((s) => s.vehicles);
  const exchangeRates = useFinanceStore((s) => s.exchangeRates);
  const settings = useFinanceStore((s) => s.settings);
  const updateSettings = useFinanceStore((s) => s.updateSettings);

  const cloudConfigured = isCloudAiConfigured(settings.aiProviderEndpoint);
  const cloudActive = cloudConfigured && settings.aiConsentGranted;

  const [messages, setMessages] = useState<AssistantMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'Ask anything about your spending, savings rate, subscriptions, budgets, or vehicles. Every answer is grounded directly in your real local ledger.',
      source: 'offline_engine',
      createdAt: new Date().toISOString(),
    },
  ]);
  const [input, setInput] = useState('');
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
    if (!question || thinking) return;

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
      <View style={[styles.navBar, { borderBottomColor: colors.hairline }]}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={[styles.headerBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <ArrowLeft size={18} color={colors.textPrimary} strokeWidth={2} />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Financial Assistant</Text>
          <View style={styles.modeRow}>
            {cloudActive ? (
              <Cloud size={11} color={colors.accent} />
            ) : (
              <Cpu size={11} color={colors.accent} />
            )}
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontSize: 11 }]}>
              {cloudActive ? 'Cloud AI Proxy' : 'Offline Engine · On-Device'}
            </Text>
          </View>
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

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 4 : 0}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.chatContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Explicit Privacy Consent Banner */}
          <Card padding="sm" style={styles.privacyCard}>
            <View style={styles.privacyRow}>
              <Lock size={15} color={colors.accent} />
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, flex: 1 }]}>
                {cloudActive
                  ? 'Cloud AI Proxy active with your consent. Only aggregated summaries are sent; zero write access.'
                  : cloudConfigured
                    ? 'Running 100% offline. Tap to review privacy consent before enabling optional Cloud AI.'
                    : 'Running 100% offline on-device. No external AI server configured — all answers are deterministic.'}
              </Text>
              {cloudConfigured ? (
                <Pressable onPress={() => setConsentSheetOpen(true)} hitSlop={8}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]}>
                    {settings.aiConsentGranted ? 'Manage' : 'Review'}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </Card>

          {/* Suggested Prompt Chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.promptsRow}
          >
            {SUGGESTED_ASSISTANT_PROMPTS.map((prompt) => (
              <Pressable
                key={prompt}
                onPress={() => sendQuestion(prompt)}
                style={({ pressed }) => [
                  styles.promptChip,
                  {
                    backgroundColor: pressed ? colors.surfacePressed : colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Sparkles size={12} color={colors.accent} />
                <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary }]}>{prompt}</Text>
              </Pressable>
            ))}
          </ScrollView>

          {/* Message Stream */}
          <View style={styles.messagesList}>
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              const supportCount = msg.supportingTransactionIds?.length ?? 0;

              return (
                <View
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
                        ? { backgroundColor: colors.textPrimary }
                        : {
                            backgroundColor: colors.surface,
                            borderColor: colors.border,
                            borderWidth: 1,
                          },
                    ]}
                  >
                    {!isUser ? (
                      <View style={styles.bubbleHeader}>
                        <Badge
                          label={msg.source === 'cloud_ai' ? 'Cloud AI' : 'Offline Engine'}
                          tone={msg.source === 'cloud_ai' ? 'transfer' : 'accent'}
                        />
                      </View>
                    ) : null}

                    <Text
                      style={[
                        TYPOGRAPHY.body,
                        {
                          color: isUser ? colors.textInverse : colors.textPrimary,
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
                          View {supportCount} supporting {supportCount === 1 ? 'transaction' : 'transactions'}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              );
            })}

            {thinking ? (
              <View style={[styles.bubbleWrap, styles.bubbleWrapAssistant]}>
                <View style={[styles.bubble, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 }]}>
                  <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                    Analyzing your ledger...
                  </Text>
                </View>
              </View>
            ) : null}
          </View>
        </ScrollView>

        {/* Composer */}
        <View style={[styles.composerBar, { backgroundColor: colors.background, borderTopColor: colors.hairline }]}>
          <View style={[styles.inputBox, { backgroundColor: colors.surface, borderColor: colors.borderStrong }]}>
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder="Ask about spending, budgets, car costs..."
              placeholderTextColor={colors.textTertiary}
              style={[styles.textInput, TYPOGRAPHY.body, { color: colors.textPrimary }]}
              onSubmitEditing={() => sendQuestion(input)}
              returnKeyType="send"
            />
            <Pressable
              onPress={() => sendQuestion(input)}
              disabled={!input.trim() || thinking}
              accessibilityRole="button"
              accessibilityLabel="Send question"
              style={[
                styles.sendBtn,
                {
                  backgroundColor: input.trim() && !thinking ? colors.accent : colors.surfaceSubtle,
                },
              ]}
            >
              <ArrowUp
                size={18}
                color={input.trim() && !thinking ? colors.onAccent : colors.textTertiary}
                strokeWidth={2.2}
              />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>

      {/* AI Privacy Consent BottomSheet */}
      <BottomSheet
        visible={consentSheetOpen}
        onClose={() => setConsentSheetOpen(false)}
        title="AI Assistant Privacy"
        subtitle="Strict read-only, privacy-minimized architecture."
        footer={
          cloudConfigured ? (
            <Button
              title={settings.aiConsentGranted ? 'Disable Cloud AI (Use Offline Only)' : 'Grant Consent & Enable Cloud AI'}
              variant={settings.aiConsentGranted ? 'secondary' : 'primary'}
              onPress={async () => {
                haptics.selection();
                await updateSettings({ aiConsentGranted: !settings.aiConsentGranted });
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
            • <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>Offline First:</Text> Mizan’s deterministic assistant answers all financial questions directly on your device without sending any data externally.
            {'\n\n'}• <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>Minimal Aggregated Payload:</Text> If you opt into Cloud AI, only high-level period totals, category summaries, and budget status are sent to your configured proxy — never raw notes, account numbers, or credentials.
            {'\n\n'}• <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>Zero Write Permissions:</Text> The assistant can never create, edit, or delete transactions.
          </Text>
          {!cloudConfigured ? (
            <Card padding="sm" style={{ backgroundColor: colors.surfaceSubtle }}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                Status: No external Cloud AI proxy (`EXPO_PUBLIC_AI_PROXY_URL`) is configured in this build. The assistant runs strictly offline.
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
  modeRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 1 },
  chatContent: { padding: SPACING.md, paddingBottom: SPACING.lg, gap: SPACING.md },
  privacyCard: {},
  privacyRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  promptsRow: { gap: 8, paddingVertical: 2 },
  promptChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  messagesList: { gap: SPACING.sm },
  bubbleWrap: { flexDirection: 'row' },
  bubbleWrapUser: { justifyContent: 'flex-end' },
  bubbleWrapAssistant: { justifyContent: 'flex-start' },
  bubble: {
    maxWidth: '88%',
    borderRadius: RADII.lg,
    padding: SPACING.md,
  },
  bubbleHeader: { marginBottom: 6 },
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
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADII.pill,
    borderWidth: 1,
    paddingLeft: SPACING.md,
    paddingRight: 6,
    minHeight: 48,
    gap: 8,
  },
  textInput: {
    flex: 1,
    paddingVertical: 10,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}),
  },
  sendBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  consentBody: { gap: SPACING.md, paddingBottom: SPACING.sm },
});
