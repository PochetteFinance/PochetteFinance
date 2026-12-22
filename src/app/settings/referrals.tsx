import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  RefreshCw,
  Share2,
  WifiOff,
} from 'lucide-react-native';
import { AssistantMark } from '@/components/AssistantMark';
import { Text, TextInput } from '@/components/Typography';
import { Button, Divider, HeroCard } from '@/components/ui';
import { ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { safeGoBack, useResponsive } from '@/hooks/useResponsive';
import {
  REFERRAL_PAID_REWARD_ANNUAL_CAP,
  REFERRAL_SETUP_REWARD_DAYS,
} from '@/membership/catalog';
import {
  claimReferralCodeOnServer,
  fetchReferralSummary,
  getPendingReferralCode,
  isValidReferralCodeFormat,
  normalizeReferralCode,
  REFERRAL_TERMS_SUMMARY,
  referralStatusLabel,
  type ReferralSummary,
} from '@/membership/referrals';
import { billing } from '@/membership/store';
import { useFinanceStore } from '@/store/useFinanceStore';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import { openScreen } from '@/utils/openScreen';

type LoadState =
  | { kind: 'loading' }
  | { kind: 'signed_out' }
  | { kind: 'offline'; message: string }
  | { kind: 'unavailable'; message: string }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; summary: ReferralSummary };

function formatShortDate(iso: string | null): string {
  if (!iso) return '—';
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return '—';
  return new Date(parsed).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function ReferralsScreen() {
  const { colors } = useTheme();
  const { isDesktop } = useResponsive();
  const desktopContentStyle = useDesktopContentStyle(640);
  const isOnline = useOnlineStatus();
  const userEmail = useFinanceStore((s) => s.syncStatus.userEmail);
  const params = useLocalSearchParams<{ code?: string }>();

  const initialParamCode =
    typeof params.code === 'string' && params.code.trim()
      ? normalizeReferralCode(params.code)
      : '';
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [refreshing, setRefreshing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [claimInput, setClaimInput] = useState(initialParamCode);
  const [claimOpen, setClaimOpen] = useState(Boolean(initialParamCode));
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimStatus, setClaimStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [termsOpen, setTermsOpen] = useState(false);

  useEffect(() => {
    if (initialParamCode) return;
    let active = true;
    void getPendingReferralCode().then((pending) => {
      if (active && pending) {
        setClaimInput(pending);
        setClaimOpen(true);
      }
    });
    return () => {
      active = false;
    };
  }, [initialParamCode]);

  const applyFetchResult = useCallback(
    (res: Awaited<ReturnType<typeof fetchReferralSummary>>) => {
      if (res.ok) {
        setState({ kind: 'ready', summary: res.data });
        return;
      }
      if (res.code === 'unauthenticated') {
        setState({ kind: 'signed_out' });
      } else if (res.code === 'offline') {
        setState({ kind: 'offline', message: res.message });
      } else if (res.code === 'backend_unavailable') {
        setState({ kind: 'unavailable', message: res.message });
      } else {
        setState({ kind: 'error', message: res.message });
      }
    },
    [],
  );

  const loadSummary = useCallback(
    async (isManualRefresh = false) => {
      if (!userEmail) {
        setState({ kind: 'signed_out' });
        return;
      }
      if (!isOnline) {
        setState({
          kind: 'offline',
          message: 'Connect to the internet to check your referral status.',
        });
        return;
      }
      if (isManualRefresh) setRefreshing(true);
      else setState({ kind: 'loading' });

      const res = await fetchReferralSummary();
      setRefreshing(false);
      applyFetchResult(res);
    },
    [applyFetchResult, isOnline, userEmail],
  );

  useEffect(() => {
    if (!userEmail || !isOnline) return;
    let active = true;
    void fetchReferralSummary().then((res) => {
      if (active) applyFetchResult(res);
    });
    return () => {
      active = false;
    };
  }, [applyFetchResult, isOnline, userEmail]);

  const effectiveState: LoadState = !userEmail
    ? { kind: 'signed_out' }
    : !isOnline
      ? {
          kind: 'offline',
          message: 'Connect to the internet to check your referral status.',
        }
      : state;

  const handleCopy = async (text: string) => {
    haptics.selection();
    try {
      if (
        Platform.OS === 'web' &&
        typeof navigator !== 'undefined' &&
        navigator.clipboard?.writeText
      ) {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
        return;
      }
      await Share.share({ message: text });
    } catch {
      // Cancelled
    }
  };

  const handleShareInvite = async (summary: ReferralSummary) => {
    haptics.selection();
    try {
      await Share.share({
        title: 'Pochette invite',
        message: `Join me on Pochette. Set up your first wallet with my link and we both get ${REFERRAL_SETUP_REWARD_DAYS} days of Plus: ${summary.shareUrl}`,
      });
    } catch {
      // Cancelled
    }
  };

  const handleClaimCode = async () => {
    const normalized = normalizeReferralCode(claimInput);
    if (!isValidReferralCodeFormat(normalized)) {
      haptics.warning();
      setClaimStatus({ ok: false, text: 'Enter a valid referral code.' });
      return;
    }
    setClaimBusy(true);
    setClaimStatus(null);
    const res = await claimReferralCodeOnServer(normalized);
    setClaimBusy(false);
    if (res.ok) {
      haptics.success();
      setClaimStatus({
        ok: true,
        text: `Applied ${res.data.attributedCode}. Add your first wallet to unlock ${REFERRAL_SETUP_REWARD_DAYS} days of Plus.`,
      });
      setClaimInput('');
      await loadSummary(true);
      void billing('refresh');
    } else {
      haptics.error();
      setClaimStatus({ ok: false, text: res.message });
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      {isDesktop ? (
        <ResponsiveHeader
          title="Invite Friends"
          backFallback="/(tabs)/more"
          maxWidth={640}
          right={
            userEmail ? (
              <Button
                title="Refresh"
                variant="secondary"
                size="sm"
                loading={refreshing}
                leftElement={<RefreshCw size={14} color={colors.textPrimary} />}
                onPress={() => void loadSummary(true)}
              />
            ) : undefined
          }
        />
      ) : (
        <View style={[styles.navBar, { borderBottomColor: colors.hairline }]}>
          <Pressable
            onPress={() => safeGoBack('/(tabs)/more')}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={styles.backBtn}
          >
            <ArrowLeft size={22} color={colors.textPrimary} strokeWidth={1.9} />
          </Pressable>
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Invite Friends</Text>
          {userEmail ? (
            <Pressable
              onPress={() => void loadSummary(true)}
              disabled={refreshing}
              accessibilityRole="button"
              accessibilityLabel="Refresh"
              style={styles.backBtn}
            >
              <RefreshCw size={18} color={colors.textPrimary} strokeWidth={1.9} />
            </Pressable>
          ) : (
            <View style={styles.navSpacer} />
          )}
        </View>
      )}

      <ScrollView
        contentContainerStyle={[styles.content, desktopContentStyle]}
        showsVerticalScrollIndicator={false}
      >
        {/* Tactile Pochette Leather Invite Pass */}
        <HeroCard cardStyle="leather_black" padding="none" style={styles.passCard}>
          <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(20, 42, 78, 0.42)' }]}
          />
          <View style={styles.passFace}>
            <View style={styles.passTop}>
              <View style={styles.passBrand}>
                <AssistantMark color="#EDF1F7" size={24} />
                <Text style={styles.passEyebrow}>POCHETTE INVITE</Text>
              </View>
              <View style={styles.passBadge}>
                <Text style={styles.passBadgeText}>+{REFERRAL_SETUP_REWARD_DAYS}d Plus</Text>
              </View>
            </View>

            <View style={styles.passBody}>
              <Text style={[TYPOGRAPHY.title2, styles.passTitle]}>
                You both get {REFERRAL_SETUP_REWARD_DAYS} days of Plus free
              </Text>
              <Text style={[TYPOGRAPHY.caption, styles.passSubtitle]}>
                No payment required when your friend sets up their first wallet.
              </Text>
            </View>

            {effectiveState.kind === 'ready' ? (
              <View style={styles.passFooter}>
                <View style={styles.codeStrip}>
                  <View style={{ flex: 1, gap: 1 }}>
                    <Text style={styles.codeLabel}>Your personal code</Text>
                    <Text selectable style={styles.codeValue}>
                      {effectiveState.summary.referralCode}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => void handleCopy(effectiveState.summary.shareUrl)}
                    accessibilityRole="button"
                    accessibilityLabel="Copy invite link"
                    style={({ pressed }) => [
                      styles.passCopyBtn,
                      pressed && { opacity: 0.75 },
                    ]}
                  >
                    {copied ? (
                      <Check size={14} color="#34C796" strokeWidth={2.6} />
                    ) : (
                      <Copy size={14} color="#EDF1F7" strokeWidth={2} />
                    )}
                    <Text
                      style={[
                        styles.passCopyText,
                        copied && { color: '#34C796' },
                      ]}
                    >
                      {copied ? 'Copied' : 'Copy'}
                    </Text>
                  </Pressable>
                </View>

                <Pressable
                  onPress={() => void handleShareInvite(effectiveState.summary)}
                  accessibilityRole="button"
                  accessibilityLabel="Share invite link"
                  style={({ pressed }) => [
                    styles.passShareBtn,
                    pressed && { opacity: 0.88 },
                  ]}
                >
                  <Share2 size={15} color="#FFFFFF" strokeWidth={2.1} />
                  <Text style={styles.passShareText}>Share invite link</Text>
                </Pressable>
              </View>
            ) : effectiveState.kind === 'loading' ? (
              <View style={styles.passStateRow}>
                <ActivityIndicator size="small" color="#DCE4EF" />
                <Text style={[TYPOGRAPHY.caption, { color: 'rgba(237,241,247,0.82)' }]}>
                  Loading your invite link…
                </Text>
              </View>
            ) : effectiveState.kind === 'signed_out' ? (
              <Pressable
                onPress={() => openScreen('/settings/sync')}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.passShareBtn,
                  pressed && { opacity: 0.88 },
                ]}
              >
                <Text style={styles.passShareText}>Sign in to get your link</Text>
              </Pressable>
            ) : (
              <View style={styles.passErrorBox}>
                <View style={styles.passErrorRow}>
                  {effectiveState.kind === 'offline' ? (
                    <WifiOff size={15} color="#DCE4EF" />
                  ) : (
                    <AlertCircle size={15} color="#F8B4B4" />
                  )}
                  <Text
                    style={[TYPOGRAPHY.caption, { color: 'rgba(237,241,247,0.88)', flex: 1 }]}
                  >
                    {effectiveState.message}
                  </Text>
                </View>
                <Pressable
                  onPress={() => void loadSummary(false)}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.passRetryBtn, pressed && { opacity: 0.75 }]}
                >
                  <Text style={styles.passRetryText}>Try again</Text>
                </Pressable>
              </View>
            )}
          </View>
        </HeroCard>

        {/* Simple 2-Step How It Works */}
        <View style={[styles.groupCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.stepRow}>
            <View style={[styles.stepNum, { backgroundColor: colors.surfaceSubtle }]}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '700' }]}>
                1
              </Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                Friend adds their first wallet
              </Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 17 }]}>
                You both receive {REFERRAL_SETUP_REWARD_DAYS} days of Plus automatically.
              </Text>
            </View>
          </View>

          <Divider />

          <View style={styles.stepRow}>
            <View style={[styles.stepNum, { backgroundColor: colors.surfaceSubtle }]}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '700' }]}>
                2
              </Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                They upgrade to Plus or Pro
              </Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 17 }]}>
                You earn 1 month of your current paid plan (up to {REFERRAL_PAID_REWARD_ANNUAL_CAP} per year).
              </Text>
            </View>
          </View>
        </View>

        {/* Activity & Rewards (Signed-in Ready State) */}
        {effectiveState.kind === 'ready' ? (
          <>
            <View style={[styles.groupCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={styles.statsStrip}>
                <View style={styles.statCell}>
                  <Text style={[TYPOGRAPHY.title3, styles.statVal, { color: colors.textPrimary }]}>
                    {effectiveState.summary.referrals.length}
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>Invited</Text>
                </View>
                <View style={[styles.statDivider, { backgroundColor: colors.hairline }]} />
                <View style={styles.statCell}>
                  <Text style={[TYPOGRAPHY.title3, styles.statVal, { color: colors.textPrimary }]}>
                    {effectiveState.summary.rewards.length}
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>Rewards</Text>
                </View>
                <View style={[styles.statDivider, { backgroundColor: colors.hairline }]} />
                <View style={styles.statCell}>
                  <Text style={[TYPOGRAPHY.title3, styles.statVal, { color: colors.textPrimary }]}>
                    {effectiveState.summary.paidRewardsUsedLast12Months}/{effectiveState.summary.paidRewardsAnnualCap}
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>Yearly cap</Text>
                </View>
              </View>

              {effectiveState.summary.referrals.length > 0 ? (
                <>
                  <Divider />
                  {effectiveState.summary.referrals.map((ref, idx) => (
                    <React.Fragment key={ref.id}>
                      <View style={styles.metaRow}>
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '500' }]}>
                            {ref.label}
                          </Text>
                          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                            {ref.setupRewardUnlockedAt
                              ? formatShortDate(ref.setupRewardUnlockedAt)
                              : ref.joinedAt
                                ? `Joined ${formatShortDate(ref.joinedAt)}`
                                : 'Invite sent'}
                          </Text>
                        </View>
                        <Text
                          style={[
                            TYPOGRAPHY.caption,
                            {
                              color: ref.status === 'reward_unlocked' ? colors.accent : colors.textSecondary,
                              fontWeight: '600',
                            },
                          ]}
                        >
                          {referralStatusLabel(ref.status)}
                        </Text>
                      </View>
                      {idx < effectiveState.summary.referrals.length - 1 ? <Divider /> : null}
                    </React.Fragment>
                  ))}
                </>
              ) : null}

              {effectiveState.summary.rewards.length > 0 ? (
                <>
                  <Divider />
                  {effectiveState.summary.rewards.map((reward, idx) => (
                    <React.Fragment key={reward.id}>
                      <View style={styles.metaRow}>
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '500' }]}>
                            {reward.kind === 'paid_conversion_month'
                              ? `1 month ${reward.tier === 'pro' ? 'Pro' : 'Plus'}`
                              : `${REFERRAL_SETUP_REWARD_DAYS} days Plus`}
                          </Text>
                          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                            {reward.status === 'active'
                              ? `Expires ${formatShortDate(reward.expiresAt)}`
                              : reward.status === 'revoked'
                                ? 'Revoked'
                                : `Ended ${formatShortDate(reward.expiresAt)}`}
                          </Text>
                        </View>
                        <Text
                          style={[
                            TYPOGRAPHY.caption,
                            {
                              color: reward.status === 'active' ? colors.accent : colors.textTertiary,
                              fontWeight: '600',
                            },
                          ]}
                        >
                          {reward.status === 'active' ? 'Active' : reward.status}
                        </Text>
                      </View>
                      {idx < effectiveState.summary.rewards.length - 1 ? <Divider /> : null}
                    </React.Fragment>
                  ))}
                </>
              ) : null}
            </View>

            {/* Redeem friend's code */}
            {!effectiveState.summary.attributedInviterCode ? (
              <View style={[styles.groupCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Pressable
                  onPress={() => setClaimOpen((v) => !v)}
                  accessibilityRole="button"
                  style={styles.metaRow}
                >
                  <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '500' }]}>
                    Have a referral code?
                  </Text>
                  {claimOpen ? (
                    <ChevronUp size={16} color={colors.textTertiary} />
                  ) : (
                    <ChevronDown size={16} color={colors.textTertiary} />
                  )}
                </Pressable>
                {claimOpen ? (
                  <>
                    <Divider />
                    <View style={styles.claimBlock}>
                      <View style={styles.claimRow}>
                        <TextInput
                          value={claimInput}
                          onChangeText={(t) => {
                            setClaimInput(normalizeReferralCode(t));
                            if (claimStatus) setClaimStatus(null);
                          }}
                          placeholder="POCH-A1B2C3"
                          placeholderTextColor={colors.textTertiary}
                          autoCapitalize="characters"
                          autoCorrect={false}
                          style={[
                            styles.codeInput,
                            {
                              color: colors.textPrimary,
                              backgroundColor: colors.surfaceSubtle,
                              borderColor: colors.border,
                            },
                          ]}
                        />
                        <Button
                          title="Apply"
                          variant="secondary"
                          size="sm"
                          loading={claimBusy}
                          disabled={!claimInput.trim() || claimBusy}
                          onPress={() => void handleClaimCode()}
                        />
                      </View>
                      {claimStatus ? (
                        <Text
                          style={[
                            TYPOGRAPHY.caption,
                            { color: claimStatus.ok ? colors.accent : colors.expense },
                          ]}
                        >
                          {claimStatus.text}
                        </Text>
                      ) : null}
                    </View>
                  </>
                ) : null}
              </View>
            ) : (
              <Text style={[TYPOGRAPHY.caption, styles.footnote, { color: colors.textSecondary }]}>
                Joined with code {effectiveState.summary.attributedInviterCode}.{' '}
                {effectiveState.summary.setupRewardClaimed
                  ? 'Setup reward unlocked.'
                  : `Add your first wallet to unlock ${REFERRAL_SETUP_REWARD_DAYS} days of Plus.`}
              </Text>
            )}
          </>
        ) : null}

        {/* Collapsible Terms */}
        <Pressable
          onPress={() => setTermsOpen((v) => !v)}
          accessibilityRole="button"
          style={styles.termsToggle}
        >
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
            Referral terms
          </Text>
          {termsOpen ? (
            <ChevronUp size={14} color={colors.textTertiary} />
          ) : (
            <ChevronDown size={14} color={colors.textTertiary} />
          )}
        </Pressable>

        {termsOpen ? (
          <View style={[styles.termsBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 18 }]}>
              {REFERRAL_TERMS_SUMMARY.temporaryExpiry}
            </Text>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 18 }]}>
              {REFERRAL_TERMS_SUMMARY.subscriptionInteraction}
            </Text>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, lineHeight: 17 }]}>
              {REFERRAL_TERMS_SUMMARY.paidConversionReward}
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navSpacer: { width: 36 },
  content: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.xxl,
    gap: SPACING.md,
  },
  passCard: {
    elevation: 4,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  passFace: {
    padding: 20,
    gap: 16,
  },
  passTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  passBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  passEyebrow: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: 'rgba(237, 241, 247, 0.85)',
  },
  passBadge: {
    backgroundColor: 'rgba(0, 0, 0, 0.34)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(237, 241, 247, 0.28)',
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  passBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#EDF1F7',
  },
  passBody: {
    gap: 5,
  },
  passTitle: {
    color: '#FFFFFF',
  },
  passSubtitle: {
    color: 'rgba(237, 241, 247, 0.78)',
    lineHeight: 17,
  },
  passFooter: {
    gap: 10,
  },
  codeStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.28)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(237, 241, 247, 0.2)',
    borderRadius: RADII.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  codeLabel: {
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    color: 'rgba(237, 241, 247, 0.62)',
  },
  codeValue: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: 1.1,
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  passCopyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADII.sm,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  passCopyText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#EDF1F7',
  },
  passShareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 44,
    borderRadius: RADII.md,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(237, 241, 247, 0.30)',
  },
  passShareText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  passStateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
  },
  passErrorBox: {
    gap: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.26)',
    borderRadius: RADII.md,
    padding: 12,
  },
  passErrorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  passRetryBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.sm,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  passRetryText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  groupCard: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  stepNum: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  statsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
  },
  statCell: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  statVal: {
    fontVariant: ['tabular-nums'],
  },
  statDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  claimBlock: {
    padding: 14,
    gap: 8,
  },
  claimRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  codeInput: {
    flex: 1,
    minHeight: 40,
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.6,
  },
  footnote: {
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  termsToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 6,
  },
  termsBox: {
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: 14,
    gap: 8,
  },
});
