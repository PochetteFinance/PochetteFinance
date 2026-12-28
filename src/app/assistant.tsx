import { useMembershipAccess } from '@/membership/access';
import { openScreen } from '@/utils/openScreen';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { AssistantMark } from '@/components/AssistantMark';
import { KeyboardClearanceView } from '@/components/KeyboardClearanceView';
import { Text, TextInput } from '@/components/Typography';
import Animated, {
  FadeIn,
  FadeInDown,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import {
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronDown,
  Cloud,
  Compass,
  FileSearch,
  Lock,
  SquarePen,
  ArrowUpRight,
  Mic,
  Square,
  ShieldCheck,
} from 'lucide-react-native';
import { AdvisorCard } from '@/components/AdvisorCard';
import { AssistantMessageText } from '@/components/AssistantMessageText';
import { AgenticInputGlow } from '@/components/AgenticInputGlow';
import { RADII, SPACING, TYPOGRAPHY, useTheme, getElevation } from '@/theme';
import { useResponsive, safeGoBack } from '@/hooks/useResponsive';
import { ResponsiveHeader } from '@/components/web/DesktopPage';
import { useFinanceStore } from '@/store/useFinanceStore';
import { useInvestmentStore } from '@/store/useInvestmentStore';
import {
  ASSET_CLASS_META,
  computePortfolioSummary,
  usdToBaseMinor,
} from '@/services/investments/portfolioEngine';
import type { AdvisorScenarioSnapshot, AssistantMessage } from '@/types/analytics';
import {
  BottomSheet,
  Button,
  ScreenContainer,
  Card,
  Divider,
  TransactionRow,
} from '@/components/ui';
import {
  answerFinancialQuestionOffline,
  askFinancialAssistant,
  isCloudAiConfigured,
  SUGGESTED_ADVISOR_PROMPTS,
  SUGGESTED_ASSISTANT_PROMPTS,
  type InvestmentAssistantHolding,
  type InvestmentAssistantSummary,
} from '@/services/ai/assistant';
import {
  AI_DAILY_LIMIT,
  getDailyAiQuota,
  type DailyAiQuota,
} from '@/services/ai/quota';
import { useDictation } from '@/components/useDictation';
import { generateId } from '@/utils/id';
import { haptics } from '@/utils/haptics';

const PRO_GATE_HIGHLIGHTS = [
  {
    icon: Compass,
    title: 'Cashflow & purchase forecasts',
    detail: 'Model trips, big purchases, and monthly runway against your real balances.',
  },
  {
    icon: FileSearch,
    title: 'Answers from your real ledger',
    detail: 'Ask about spending trends, subscriptions, budgets, or vehicle costs in plain language.',
  },
  {
    icon: ShieldCheck,
    title: 'Private & strictly read-only',
    detail: `Up to ${AI_DAILY_LIMIT} Cloud AI requests/day plus unlimited offline answers.`,
  },
] as const;

export default function AssistantScreen() {
  const { canUsePro } = useMembershipAccess();
  const { colors } = useTheme();
  if (canUsePro) return <AssistantChat />;

  return (
    <ScreenContainer scroll cloudRefresh={false} maxWidth={560}>
      <ResponsiveHeader title="Ask Pochette" backFallback="/(tabs)" />
      <View style={styles.proGateWrap}>
        <View style={styles.proGateHero}>
          <View style={[styles.proGateMarkBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <AssistantMark color={colors.textPrimary} size={28} />
          </View>
          <View style={[styles.proGatePill, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600', letterSpacing: 0.5 }]}>
              POCHETTE PRO
            </Text>
          </View>
          <Text style={[TYPOGRAPHY.title1, { color: colors.textPrimary, textAlign: 'center' }]}>
            Your private AI advisor
          </Text>
          <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, textAlign: 'center', lineHeight: 20 }]}>
            Ask anything about your spending, test what-if plans, and get clear answers backed by your real transactions.
          </Text>
        </View>

        <Card padding="none" style={styles.proGateCard}>
          {PRO_GATE_HIGHLIGHTS.map((item, idx) => {
            const Icon = item.icon;
            return (
              <React.Fragment key={item.title}>
                <View style={styles.proGateRow}>
                  <View style={[styles.proGateIconWrap, { backgroundColor: colors.surfaceSubtle }]}>
                    <Icon size={17} color={colors.textPrimary} strokeWidth={1.9} />
                  </View>
                  <View style={styles.proGateRowCopy}>
                    <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                      {item.title}
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 18 }]}>
                      {item.detail}
                    </Text>
                  </View>
                </View>
                {idx < PRO_GATE_HIGHLIGHTS.length - 1 ? <Divider inset={62} /> : null}
              </React.Fragment>
            );
          })}
        </Card>

        <View style={styles.proGateActions}>
          <Button
            title="View Pochette Pro"
            onPress={() => openScreen('/settings/membership?plan=pro')}
            fullWidth
          />
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, textAlign: 'center' }]}>
            Included in Pochette Pro. Manage or cancel anytime once billing is live.
          </Text>
        </View>
      </View>
    </ScreenContainer>
  );
}

function AssistantChat() {
  const { colors, reducedMotion, isDark, accentPreset } = useTheme();
  const { isDesktop } = useResponsive();

  const accounts = useFinanceStore((s) => s.accounts);
  const categories = useFinanceStore((s) => s.categories);
  const transactions = useFinanceStore((s) => s.transactions);
  const budgets = useFinanceStore((s) => s.budgets);
  const recurringRules = useFinanceStore((s) => s.recurringRules);
  const savingsGoals = useFinanceStore((s) => s.savingsGoals);
  const vehicles = useFinanceStore((s) => s.vehicles);
  const exchangeRates = useFinanceStore((s) => s.exchangeRates);
  const goalContributions = useFinanceStore((s) => s.goalContributions);
  const recurringOccurrences = useFinanceStore((s) => s.recurringOccurrences);
  const iouPeople = useFinanceStore((s) => s.iouPeople);
  const iouItems = useFinanceStore((s) => s.iouItems);
  const syncStatus = useFinanceStore((s) => s.syncStatus);
  const triggerSync = useFinanceStore((s) => s.triggerSync);
  const signedIn = Boolean(syncStatus.userEmail);
  const settings = useFinanceStore((s) => s.settings);
  const updateSettings = useFinanceStore((s) => s.updateSettings);

  const invHydrated = useInvestmentStore((s) => s.isHydrated);
  const hydrateInvestments = useInvestmentStore((s) => s.hydrate);
  const manualInvestments = useInvestmentStore((s) => s.investments);
  const investmentQuotes = useInvestmentStore((s) => s.quotes);
  const binanceSnapshot = useInvestmentStore((s) => s.binance);
  const investmentSnapshots = useInvestmentStore((s) => s.snapshots);

  useEffect(() => {
    if (!invHydrated) {
      void hydrateInvestments();
    }
  }, [invHydrated, hydrateInvestments]);

  const cloudConfigured = isCloudAiConfigured(settings.aiProviderEndpoint);
  const [dictated, setDictated] = useState(false);
  const cloudActive = cloudConfigured && settings.aiConsentGranted && !dictated;

  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [input, setInput] = useState('');
  const voice = useDictation(input, text => {
    // Editing part of a transcript must never turn it into a cloud request.
    setDictated(true);
    setInput(text);
  });
  const [thinking, setThinking] = useState(false);
  const [advisorMode, setAdvisorMode] = useState(false);
  const [isScreenFocused, setIsScreenFocused] = useState(true);
  const [dailyQuota, setDailyQuota] = useState<DailyAiQuota | null>(null);
  const advisorProgress = useSharedValue(0);

  const refreshDailyQuota = useCallback(() => {
    void getDailyAiQuota().then(setDailyQuota);
  }, []);

  useFocusEffect(
    useCallback(() => {
      setIsScreenFocused(true);
      refreshDailyQuota();
      return () => {
        setIsScreenFocused(false);
      };
    }, [refreshDailyQuota]),
  );

  useEffect(() => {
    advisorProgress.value = withTiming(advisorMode ? 1 : 0, {
      duration: reducedMotion ? 100 : 220,
    });
  }, [advisorMode, reducedMotion, advisorProgress]);

  const advisorPillAnimatedStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      advisorProgress.value,
      [0, 1],
      [colors.surface, colors.accent],
    ),
    borderColor: interpolateColor(
      advisorProgress.value,
      [0, 1],
      [colors.border, colors.accent],
    ),
  }), [colors.surface, colors.accent, colors.border]);

  const [consentSheetOpen, setConsentSheetOpen] = useState(false);
  const [pendingAdvisorEnable, setPendingAdvisorEnable] = useState(false);
  const [supportingIds, setSupportingIds] = useState<string[] | null>(null);

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const investmentSummary = useMemo<InvestmentAssistantSummary | null>(() => {
    const portfolio = computePortfolioSummary({
      investments: manualInvestments,
      quotes: investmentQuotes,
      binance: binanceSnapshot,
      snapshots: investmentSnapshots,
      baseCurrency: settings.baseCurrency,
      exchangeRates,
    });
    if (!portfolio.hasAnyInvestments) return null;

    const holdings: InvestmentAssistantHolding[] = portfolio.valuedManualItems.map((v) => ({
      name: v.item.name,
      symbol: v.item.symbol,
      assetClass: ASSET_CLASS_META[v.item.assetClass]?.label ?? v.item.assetClass,
      quantity: v.item.quantity,
      valueBaseMinor: v.valueBaseMinor,
      gainBaseMinor: v.gainBaseMinor,
      gainPct: v.gainPct,
      source: 'manual',
    }));

    if (binanceSnapshot.connected && binanceSnapshot.holdings.length > 0) {
      const byAsset = new Map<string, { totalQty: number; valueUsd: number }>();
      for (const h of binanceSnapshot.holdings) {
        if (h.valueUsd <= 0.01) continue;
        const sym = h.asset.toUpperCase();
        const prev = byAsset.get(sym) ?? { totalQty: 0, valueUsd: 0 };
        prev.totalQty += h.total;
        prev.valueUsd += h.valueUsd;
        byAsset.set(sym, prev);
      }
      for (const [sym, agg] of byAsset.entries()) {
        const conv = usdToBaseMinor(agg.valueUsd, settings.baseCurrency, exchangeRates);
        holdings.push({
          name: sym,
          symbol: sym,
          assetClass: 'Crypto',
          quantity: agg.totalQty,
          valueBaseMinor: conv.minor,
          gainBaseMinor: null,
          gainPct: null,
          source: 'binance',
        });
      }
    }

    return {
      totalBaseMinor: portfolio.totalBaseMinor,
      binanceBaseMinor: portfolio.binanceBaseMinor,
      manualBaseMinor: portfolio.manualBaseMinor,
      totalGainBaseMinor: portfolio.totalGainBaseMinor,
      totalGainPct: portfolio.totalGainPct,
      holdings,
      allocation: portfolio.allocation.map((a) => ({
        label: a.label,
        valueBaseMinor: a.valueBaseMinor,
        sharePct: a.sharePct,
      })),
    };
  }, [
    manualInvestments,
    investmentQuotes,
    binanceSnapshot,
    investmentSnapshots,
    settings.baseCurrency,
    exchangeRates,
  ]);

  const assistantCtx = useMemo(
    () => ({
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
      iouPeople,
      iouItems,
      includeIousInNetWorth: settings.includeIousInNetWorth,
      investmentSummary,
      baseCurrency: settings.baseCurrency,
    }),
    [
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
      iouPeople,
      iouItems,
      settings.includeIousInNetWorth,
      investmentSummary,
      settings.baseCurrency,
    ],
  );

  const lastAdvisorScenario: AdvisorScenarioSnapshot | null = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const sc = messages[i].advisorReport?.scenario;
      if (sc) return sc;
    }
    return null;
  }, [messages]);

  const activePrompts = advisorMode ? SUGGESTED_ADVISOR_PROMPTS : SUGGESTED_ASSISTANT_PROMPTS;

  const supportingTransactions = useMemo(() => {
    if (!supportingIds) return [];
    const idSet = new Set(supportingIds);
    return transactions
      .filter((t) => !t.deletedAt && idSet.has(t.id))
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  }, [supportingIds, transactions]);

  const handleToggleAdvisor = () => {
    haptics.selection();
    if (advisorMode) {
      setAdvisorMode(false);
      return;
    }

    if (!settings.aiConsentGranted) {
      setPendingAdvisorEnable(true);
      setConsentSheetOpen(true);
      return;
    }

    setAdvisorMode(true);

    if (!signedIn) {
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last?.actionPrompt === 'sign_in') return prev;
        return [
          ...prev,
          {
            id: generateId(),
            role: 'assistant',
            content:
              'Sign in to your cloud account so Advisor can read your synced financial data.',
            source: 'cloud_advisor',
            createdAt: new Date().toISOString(),
            disclaimer: 'Advisor requires an active cloud session.',
            actionPrompt: 'sign_in',
          },
        ];
      });
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);
    }
  };

  const sendQuestion = async (rawQuestion: string) => {
    const question = rawQuestion.trim();
    if (!question || thinking || voice.listening) return;

    haptics.light();
    const history = messages.slice(-16).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const userMsg: AssistantMessage = {
      id: generateId(),
      role: 'user',
      content: question,
      source: advisorMode ? 'cloud_advisor' : cloudActive ? 'cloud_ai' : 'offline_engine',
      createdAt: new Date().toISOString(),
    };

    const wasDictated = dictated;
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setDictated(false);
    setThinking(true);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);

    try {
      const reply = !advisorMode && wasDictated
        ? answerFinancialQuestionOffline(question, assistantCtx, {
            advisorMode: false,
            previousScenario: lastAdvisorScenario,
            history,
          })
        : await askFinancialAssistant({
            question,
            ctx: assistantCtx,
            consentGranted: settings.aiConsentGranted,
            ledgerConsentGranted: settings.aiLedgerConsentGranted,
            customEndpoint: settings.aiProviderEndpoint,
            advisorMode,
            previousScenario: lastAdvisorScenario,
            history,
            syncBeforeAdvisor:
              advisorMode && signedIn && syncStatus.pendingCount > 0 && !syncStatus.isSyncing
                ? () => triggerSync()
                : undefined,
          });
      setMessages((prev) => [...prev, reply]);
      refreshDailyQuota();
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    } finally {
      setThinking(false);
    }
  };

  const isCloudLive = cloudActive && signedIn;
  const isCloudSelected = cloudConfigured && settings.aiConsentGranted;

  const selectAiMode = async (modeChoice: 'offline' | 'cloud') => {
    haptics.selection();
    if (modeChoice === 'offline') {
      await updateSettings({ aiConsentGranted: false, aiLedgerConsentGranted: false });
      setAdvisorMode(false);
      setPendingAdvisorEnable(false);
      setConsentSheetOpen(false);
      return;
    }
    if (!cloudConfigured) return;
    await updateSettings({ aiConsentGranted: true, aiLedgerConsentGranted: true });
    setMessages((prev) => prev.filter((m) => m.actionPrompt !== 'enable_cloud_ai'));
    if (pendingAdvisorEnable) {
      setAdvisorMode(true);
    }
    setPendingAdvisorEnable(false);
    setConsentSheetOpen(false);
  };

  const modePillButton = (
    <Pressable
      onPress={() => {
        haptics.selection();
        setConsentSheetOpen(true);
      }}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={`Assistant mode: ${isCloudLive ? 'Cloud AI' : 'On-device'}. Tap to switch.`}
      style={({ pressed }) => [
        styles.modePillBtn,
        {
          backgroundColor: isCloudLive
            ? colors.accentSoft
            : pressed
              ? colors.surfacePressed
              : colors.surface,
          borderColor: isCloudLive ? colors.accent : colors.border,
          opacity: pressed ? 0.88 : 1,
        },
      ]}
    >
      <View
        style={[
          styles.modePillDot,
          { backgroundColor: isCloudLive ? colors.accent : colors.textTertiary },
        ]}
      />
      <Text
        style={[
          TYPOGRAPHY.caption,
          {
            color: isCloudLive ? colors.accent : colors.textPrimary,
            fontWeight: '600',
          },
        ]}
      >
        {isCloudLive ? 'Cloud AI' : 'On-device'}
      </Text>
      <ChevronDown
        size={13}
        color={isCloudLive ? colors.accent : colors.textTertiary}
        strokeWidth={2.2}
      />
    </Pressable>
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      {/* Header */}
      {isDesktop ? (
        <ResponsiveHeader
          title="Ask Pochette"
          subtitle={
            advisorMode
              ? 'AI Advisor · Online'
              : isCloudLive
                ? 'Cloud AI · Synced'
                : 'Private on-device assistant'
          }
          hideBackOnDesktop
          maxWidth={860}
          right={modePillButton}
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
          <View style={styles.headerCenter} pointerEvents="none">
            <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Pochette</Text>
            {advisorMode ? (
              <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]}>
                Advisor
              </Text>
            ) : null}
          </View>
          {modePillButton}
        </View>
      )}

      <KeyboardClearanceView
        style={[
          styles.flex,
          isDesktop && {
            width: '100%',
            maxWidth: 860,
            alignSelf: 'center',
          },
        ]}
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
              {voice.listening && (
                <Text style={[TYPOGRAPHY.body, styles.introText, { color: colors.textSecondary }]}>
                  {input || 'Tap stop to review your question.'}
                </Text>
              )}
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
                        : {
                            paddingHorizontal: 2,
                            paddingVertical: 6,
                            maxWidth: '100%',
                            width: '100%',
                          },
                    ]}
                  >
                    {!isUser ? (
                      <View style={styles.bubbleHeader}>
                        <AssistantMark size={21} />
                        <Text style={[TYPOGRAPHY.callout, { color: colors.textSecondary }]}>
                          {msg.source === 'cloud_advisor'
                            ? 'Pochette · Advisor'
                            : msg.source === 'offline_advisor'
                              ? 'Pochette · Offline Advisor'
                              : msg.source === 'cloud_ai'
                                ? 'Pochette · Cloud AI'
                                : 'Pochette'}
                        </Text>
                      </View>
                    ) : null}

                    {!isUser && msg.advisorReport ? (
                      <View style={{ gap: SPACING.md }}>
                        {msg.source === 'cloud_advisor' &&
                        msg.content.trim().length > 0 &&
                        msg.content.trim() !== msg.advisorReport.verdictSubtitle.trim() ? (
                          <AssistantMessageText content={msg.content} />
                        ) : null}
                        <AdvisorCard
                          report={
                            msg.advisorReport.followUps.length > 0 || !msg.followUps?.length
                              ? msg.advisorReport
                              : { ...msg.advisorReport, followUps: msg.followUps }
                          }
                          masked={settings.hideBalances}
                          disabled={thinking || voice.listening}
                          badgeLabel={
                            msg.source === 'cloud_advisor'
                              ? 'Cloud Advisor · Gemini'
                              : 'On-device analysis'
                          }
                          onSelectFollowUp={(prompt) => void sendQuestion(prompt)}
                        />
                      </View>
                    ) : !isUser ? (
                      <AssistantMessageText content={msg.content} />
                    ) : (
                      <Text
                        style={[
                          TYPOGRAPHY.body,
                          {
                            color: colors.textPrimary,
                            lineHeight: 23,
                            fontVariant: ['tabular-nums'],
                          },
                        ]}
                      >
                        {msg.content}
                      </Text>
                    )}

                    {!isUser && !msg.advisorReport && msg.followUps && msg.followUps.length > 0 ? (
                      <View style={styles.followUpsWrap}>
                        {msg.followUps.map((chip) => (
                          <Pressable
                            key={`${chip.label}-${chip.prompt}`}
                            disabled={thinking || voice.listening}
                            onPress={() => void sendQuestion(chip.prompt)}
                            accessibilityRole="button"
                            style={({ pressed }) => [
                              styles.followUpChip,
                              {
                                borderColor: colors.border,
                                backgroundColor: pressed ? colors.accentSoft : colors.surface,
                              },
                            ]}
                          >
                            <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '600' }]}>
                              {chip.label}
                            </Text>
                            <ArrowUpRight size={13} color={colors.textSecondary} />
                          </Pressable>
                        ))}
                      </View>
                    ) : null}

                    {!isUser && msg.actionPrompt ? (
                      <Pressable
                        onPress={() => {
                          haptics.selection();
                          if (msg.actionPrompt === 'enable_cloud_ai') {
                            setConsentSheetOpen(true);
                          } else if (msg.actionPrompt === 'sign_in') {
                            openScreen('/settings/sync' as never);
                          }
                        }}
                        style={[
                          styles.supportBtn,
                          { backgroundColor: colors.accentSoft, borderColor: colors.accent },
                        ]}
                      >
                        <ShieldCheck size={14} color={colors.accent} />
                        <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '700' }]}>
                          {msg.actionPrompt === 'enable_cloud_ai'
                            ? 'Enable Cloud AI'
                            : 'Open Cloud Sync Settings'}
                        </Text>
                      </Pressable>
                    ) : null}

                    {msg.disclaimer &&
                    !(
                      msg.source === 'cloud_advisor' &&
                      /^analyzed live from your synced\b/i.test(msg.disclaimer.trim())
                    ) ? (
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
                    {advisorMode ? 'Analyzing your finances…' : 'Checking your transactions…'}
                  </Text>
                </View>
              </View>
            ) : null}
          </View>
        </ScrollView>

        {!messages.length && !voice.listening && (
          <ScrollView horizontal style={{ flexGrow: 0 }} showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.prompts} keyboardShouldPersistTaps="handled">
            {activePrompts.map(prompt => (
              <Pressable key={prompt} onPress={() => sendQuestion(prompt)}
                accessibilityRole="button" style={({ pressed }) => [styles.promptChip, {
                  borderColor: colors.border,
                  backgroundColor: pressed ? colors.accentSoft : colors.surface,
                }]}>
                <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>{prompt}</Text>
                <ArrowUpRight size={15} color={colors.textSecondary} />
              </Pressable>
            ))}
          </ScrollView>
        )}

        {/* Composer */}
        <View style={[styles.composerBar, { backgroundColor: colors.background, borderTopColor: colors.hairline }]}>
          {/* Advisor Mode Toggle Row */}
          <View style={styles.modeRow}>
            <Animated.View style={[styles.advisorToggleWrap, advisorPillAnimatedStyle]}>
              <Pressable
                onPress={handleToggleAdvisor}
                accessibilityRole="switch"
                accessibilityState={{ checked: advisorMode }}
                accessibilityLabel="Toggle Online Advisor mode"
                style={({ pressed }) => [
                  styles.advisorTogglePill,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Compass
                  size={14}
                  color={advisorMode ? colors.onAccent : colors.textSecondary}
                  strokeWidth={2.1}
                />
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    {
                      color: advisorMode ? colors.onAccent : colors.textSecondary,
                      fontWeight: advisorMode ? '700' : '600',
                    },
                  ]}
                >
                  Advisor
                </Text>
                <Animated.View
                  key={advisorMode ? 'on' : 'off'}
                  entering={reducedMotion ? undefined : FadeIn.duration(160)}
                >
                  <Text
                    style={[
                      TYPOGRAPHY.caption,
                      {
                        color: advisorMode ? colors.onAccent : colors.textTertiary,
                        opacity: advisorMode ? 0.88 : 1,
                        fontSize: 11,
                      },
                    ]}
                  >
                    {advisorMode ? '· Online' : 'Off'}
                  </Text>
                </Animated.View>
              </Pressable>
            </Animated.View>
            {(advisorMode || (cloudActive && signedIn)) && dailyQuota ? (
              <Text
                accessibilityLabel={`${dailyQuota.remaining} of ${dailyQuota.limit} Cloud AI requests left today`}
                style={[
                  TYPOGRAPHY.caption,
                  {
                    color:
                      dailyQuota.remaining === 0
                        ? colors.expense
                        : dailyQuota.remaining <= 5
                          ? colors.warning
                          : colors.textTertiary,
                    fontVariant: ['tabular-nums'],
                    fontSize: 11.5,
                  },
                ]}
              >
                {dailyQuota.remaining === 0
                  ? `0/${dailyQuota.limit} left · Resets UTC midnight`
                  : `${dailyQuota.remaining}/${dailyQuota.limit} left today`}
              </Text>
            ) : null}
          </View>

          <View style={[styles.inputBox, messages.length > 0 && { paddingLeft: 6 }, getElevation(1, isDark), { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <AgenticInputGlow
              active={advisorMode}
              isDark={isDark}
              accentPreset={accentPreset}
              isFocused={isScreenFocused}
              reducedMotion={reducedMotion}
              borderRadius={28}
            />
            {messages.length > 0 && (
              <Pressable accessibilityRole="button" accessibilityLabel="New chat" disabled={thinking || voice.listening}
                style={styles.sendBtn} onPress={() => { setMessages([]); setInput(''); setDictated(false); }}>
                <SquarePen size={19} color={colors.textSecondary} />
              </Pressable>
            )}
            <TextInput
              editable={!voice.listening}
              value={input}
              onChangeText={setInput}
              placeholder={advisorMode ? 'Ask Advisor' : 'Ask Pochette'}
              multiline
              scrollEnabled
              submitBehavior="submit"
              placeholderTextColor={advisorMode ? colors.textSecondary : colors.textTertiary}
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
              style={[styles.sendBtn, { backgroundColor: voice.listening ? colors.expense : 'transparent' }]}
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
            {voice.error ||
              (voice.listening
                ? 'Listening… Tap stop to review.'
                : advisorMode
                  ? 'Online Advisor · Powered by Gemini.'
                  : 'Dictated questions stay on this device.')}
          </Text>
        </View>
      </KeyboardClearanceView>

      {/* Assistant Mode & Privacy BottomSheet */}
      <BottomSheet
        visible={consentSheetOpen}
        onClose={() => {
          setPendingAdvisorEnable(false);
          setConsentSheetOpen(false);
        }}
        title={pendingAdvisorEnable ? 'Enable Cloud AI for Advisor' : 'Assistant Mode'}
        subtitle={
          pendingAdvisorEnable
            ? 'Advisor mode requires Cloud AI to analyze your synced finances.'
            : 'Switch between private on-device answers and online Cloud AI.'
        }
      >
        <View style={styles.consentBody}>
          {/* Option 1: On-device */}
          <Pressable
            onPress={() => void selectAiMode('offline')}
            accessibilityRole="radio"
            accessibilityState={{ checked: !isCloudSelected }}
            style={({ pressed }) => [
              styles.modeOptionCard,
              {
                backgroundColor: !isCloudSelected
                  ? colors.accentSoft
                  : pressed
                    ? colors.surfacePressed
                    : colors.surface,
                borderColor: !isCloudSelected ? colors.accent : colors.border,
              },
            ]}
          >
            <View
              style={[
                styles.modeOptionIcon,
                {
                  backgroundColor: !isCloudSelected ? colors.surface : colors.surfaceSubtle,
                },
              ]}
            >
              <Lock
                size={18}
                color={!isCloudSelected ? colors.accent : colors.textSecondary}
                strokeWidth={2}
              />
            </View>
            <View style={styles.modeOptionCopy}>
              <View style={styles.modeOptionTitleRow}>
                <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '700' }]}>
                  On-device
                </Text>
                <View
                  style={[
                    styles.modeOptionTag,
                    { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                  ]}
                >
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontSize: 11, fontWeight: '600' }]}>
                    Offline · Unlimited
                  </Text>
                </View>
              </View>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 18 }]}>
                Instant answers for spending, budgets, shared splits, investments, and cash-flow forecasts. Everything stays on your phone.
              </Text>
            </View>
            <View
              style={[
                styles.modeRadio,
                {
                  backgroundColor: !isCloudSelected ? colors.accent : 'transparent',
                  borderColor: !isCloudSelected ? colors.accent : colors.borderStrong,
                },
              ]}
            >
              {!isCloudSelected ? <Check size={13} color={colors.onAccent} strokeWidth={2.8} /> : null}
            </View>
          </Pressable>

          {/* Option 2: Cloud AI */}
          <Pressable
            disabled={!cloudConfigured}
            onPress={() => void selectAiMode('cloud')}
            accessibilityRole="radio"
            accessibilityState={{ checked: isCloudSelected, disabled: !cloudConfigured }}
            style={({ pressed }) => [
              styles.modeOptionCard,
              {
                backgroundColor: isCloudSelected
                  ? colors.accentSoft
                  : pressed
                    ? colors.surfacePressed
                    : colors.surface,
                borderColor: isCloudSelected ? colors.accent : colors.border,
                opacity: cloudConfigured ? 1 : 0.55,
              },
            ]}
          >
            <View
              style={[
                styles.modeOptionIcon,
                {
                  backgroundColor: isCloudSelected ? colors.surface : colors.surfaceSubtle,
                },
              ]}
            >
              <Cloud
                size={18}
                color={isCloudSelected ? colors.accent : colors.textSecondary}
                strokeWidth={2}
              />
            </View>
            <View style={styles.modeOptionCopy}>
              <View style={styles.modeOptionTitleRow}>
                <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '700' }]}>
                  Cloud AI
                </Text>
                <View
                  style={[
                    styles.modeOptionTag,
                    { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                  ]}
                >
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontSize: 11, fontWeight: '600' }]}>
                    {!cloudConfigured
                      ? 'Unavailable'
                      : dailyQuota
                        ? `${dailyQuota.remaining}/${dailyQuota.limit} left`
                        : `Up to ${AI_DAILY_LIMIT}/day`}
                  </Text>
                </View>
              </View>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 18 }]}>
                Natural conversations and deep Advisor planning using your synced finances. Private notes and credentials are never shared.
              </Text>
              {cloudConfigured && !signedIn ? (
                <Pressable
                  onPress={() => {
                    haptics.selection();
                    setPendingAdvisorEnable(false);
                    setConsentSheetOpen(false);
                    openScreen('/settings/sync' as never);
                  }}
                  style={styles.modeSignInRow}
                >
                  <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '700' }]}>
                    Sign in to sync with Cloud AI
                  </Text>
                  <ArrowUpRight size={13} color={colors.accent} />
                </Pressable>
              ) : null}
            </View>
            <View
              style={[
                styles.modeRadio,
                {
                  backgroundColor: isCloudSelected ? colors.accent : 'transparent',
                  borderColor: isCloudSelected ? colors.accent : colors.borderStrong,
                },
              ]}
            >
              {isCloudSelected ? <Check size={13} color={colors.onAccent} strokeWidth={2.8} /> : null}
            </View>
          </Pressable>

          {/* Privacy Guarantee Strip */}
          <View
            style={[
              styles.privacyStrip,
              { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
            ]}
          >
            <ShieldCheck size={15} color={colors.textSecondary} strokeWidth={2} />
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, flex: 1, lineHeight: 17 }]}>
              Read-only access. Pochette can never edit or delete your records, and dictated questions always stay on your device.
            </Text>
          </View>
        </View>
      </BottomSheet>

      {/* Supporting Transactions Drawer */}
      <BottomSheet
        visible={supportingIds !== null}
        onClose={() => setSupportingIds(null)}
        title="Supporting Transactions"
        subtitle={`${supportingTransactions.length} real transactions backing this answer`}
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
                  openScreen(`/transaction/${tx.id}` as never);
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
  headerCenter: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modePillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 11,
    borderRadius: 999,
    borderWidth: 1,
  },
  modePillDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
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
  modeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 8,
  },
  advisorToggleWrap: {
    borderRadius: 999,
    borderWidth: 1,
    overflow: 'hidden',
  },
  advisorTogglePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderRadius: 28,
    borderWidth: 1,
    paddingLeft: SPACING.md,
    paddingRight: 7,
    paddingVertical: 7,
    minHeight: 58,
    gap: 8,
  },
  textInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 42,
    maxHeight: 120,
    lineHeight: 22,
    textAlignVertical: 'center',
    paddingTop: 10,
    paddingBottom: 10,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none', resize: 'none', fieldSizing: 'content' } as object) : {}),
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  consentBody: { gap: SPACING.sm, paddingBottom: SPACING.sm },
  modeOptionCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    borderRadius: RADII.lg,
    borderWidth: 1,
  },
  modeOptionIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  modeOptionCopy: {
    flex: 1,
    gap: 4,
  },
  modeOptionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  modeOptionTag: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  modeSignInRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
    alignSelf: 'flex-start',
  },
  modeRadio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  privacyStrip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 2,
  },
  followUpsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: SPACING.sm,
  },
  followUpChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  proGateWrap: {
    gap: SPACING.lg,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.xl,
  },
  proGateHero: {
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.sm,
  },
  proGateMarkBox: {
    width: 56,
    height: 56,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  proGatePill: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  proGateCard: {
    overflow: 'hidden',
  },
  proGateRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  proGateIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  proGateRowCopy: {
    flex: 1,
    gap: 2,
  },
  proGateActions: {
    gap: 8,
    marginTop: 2,
  },
});
