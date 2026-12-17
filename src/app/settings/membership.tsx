import { useEffect, useState, type ReactNode } from 'react';
import { Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useLocalSearchParams } from 'expo-router';
import { Mail } from 'lucide-react-native';
import { BillingPeriodPicker } from '@/membership/BillingPeriodPicker';
import { MembershipPlanPicker, type MembershipPlan } from '@/membership/PlanCards';
import { Text } from '@/components/Typography';
import { Button, ScreenContainer } from '@/components/ui';
import { ResponsiveHeader } from '@/components/web/DesktopPage';
import { billing, billingEnabled, useMembership } from '@/membership/store';
import { previewPrices, type BillingInterval } from '@/membership/offer';
import { TYPOGRAPHY, useTheme } from '@/theme';
import { openScreen } from '@/utils/openScreen';

const EASE_OUT_CUBIC = Easing.out(Easing.cubic);

function EntranceReveal({
  delay,
  offsetY = 18,
  duration = 400,
  reducedMotion,
  children,
}: {
  delay: number;
  offsetY?: number;
  duration?: number;
  reducedMotion: boolean;
  children: ReactNode;
}) {
  const progress = useSharedValue(reducedMotion ? 1 : 0);

  useEffect(() => {
    if (reducedMotion) {
      progress.set(1);
      return;
    }
    progress.set(withDelay(delay, withTiming(1, { duration, easing: EASE_OUT_CUBIC })));
  }, [delay, duration, progress, reducedMotion]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: interpolate(progress.value, [0, 1], [offsetY, 0]) }],
  }));

  return <Animated.View style={animStyle}>{children}</Animated.View>;
}

export default function Membership() {
  const { colors, reducedMotion } = useTheme();
  const { busy, plus, pro, info, owner, offers, message } = useMembership();
  const { plan: requestedPlan, interval: requestedInterval } = useLocalSearchParams<{ plan?: string; interval?: string }>();
  const [chosenPlan, setPlan] = useState<MembershipPlan>();
  const [previewNotice, setPreviewNotice] = useState<string | null>(null);
  const plan = chosenPlan ?? (requestedPlan === 'pro' ? 'pro' : 'plus');
  const [chosen, setChosen] = useState<BillingInterval>();
  const initialInterval = requestedInterval === 'year' ? 'year' : requestedInterval === 'month' ? 'month' : undefined;
  const paidPlan = plan === 'free' ? null : plan;
  const tierOffers = paidPlan ? offers[paidPlan] : undefined;
  const interval = chosen ?? initialInterval ?? (tierOffers?.year && !tierOffers.month ? 'year' : 'month');
  const offer = tierOffers?.[interval];
  const planPrices = billingEnabled ? offers : previewPrices;
  const prices = paidPlan ? planPrices[paidPlan] : undefined;
  const tierName = plan === 'pro' ? 'Pro' : 'Plus';
  const membership = pro ?? plus;
  const currentPlan = pro ? 'pro' : plus ? 'plus' : 'free';
  const isCurrent = !!info && plan === currentPlan;
  const store = Platform.OS === 'ios' ? 'App Store' : 'Google Play';
  const date = membership?.expirationDate && new Date(membership.expirationDate).toLocaleDateString();
  const status = isCurrent
    ? (date ? (membership?.willRenew ? 'Renews ' : 'Access until ') + date : 'Current plan')
    : paidPlan && !billingEnabled ? 'USD preview' : undefined;
  const managementURL = info?.managementURL;
  const manage = managementURL && /^https:\/\/(apps\.apple\.com|play\.google\.com)\//.test(managementURL);
  const secondary = { color: colors.textSecondary };
  const caption = [TYPOGRAPHY.caption, secondary];
  const footerLinks = [
    ...(billingEnabled && owner
      ? [{ key: 'restore', label: 'Restore purchases', onPress: () => void billing('restore'), disabled: busy }]
      : []),
    { key: 'terms', label: 'Terms & Conditions', onPress: () => openScreen('/settings/terms'), disabled: false },
    { key: 'privacy', label: 'Privacy Policy', onPress: () => openScreen('/settings/privacy'), disabled: false },
  ];

  return (
    <ScreenContainer scroll cloudRefresh={false} maxWidth={540}>
      <ResponsiveHeader title="Membership" backFallback="/settings" maxWidth={540} bordered={false} />
      <View style={styles.content}>
        <MembershipPlanPicker
          plan={plan}
          onChange={setPlan}
          status={status}
          prices={membership ? undefined : planPrices}
          interval={interval}
          preview={!billingEnabled}
        />

        <EntranceReveal delay={180} reducedMotion={reducedMotion}>
          <View style={styles.actionsGroup}>
            {plan === 'free' && !membership && (
              <Button
                title="Try Pro — 7 days free"
                variant="secondary"
                onPress={() => setPlan('pro')}
                fullWidth
              />
            )}

            {paidPlan && !membership && (
              <View style={styles.section}>
                <BillingPeriodPicker
                  interval={interval}
                  plan={paidPlan}
                  onChange={setChosen}
                  prices={prices}
                  disabled={busy}
                  preview={!billingEnabled}
                />
                {offer ? (
                  <>
                    <Button
                      title={paidPlan === 'pro' && offer.trial ? 'Start 7-day free trial' : 'Subscribe to ' + tierName}
                      onPress={() => void billing('buy', interval, paidPlan)}
                      loading={busy}
                      disabled={busy}
                      fullWidth
                    />
                    <Text style={caption}>
                      {paidPlan === 'pro' && offer.trial
                        ? `7 days free, then ${offer.price} per ${interval}. Cancel at least 24 hours before the trial ends to avoid a charge. `
                        : ''}
                      Renews automatically until canceled in {store}.{paidPlan === 'pro' ? ' Pro includes up to 15 Cloud AI requests per day (requires internet and your permission).' : ''}
                    </Text>
                  </>
                ) : !billingEnabled ? (
                  <>
                    <Button
                      title={paidPlan === 'pro' ? 'Start 7-day free trial' : 'Subscribe to Plus'}
                      onPress={() =>
                        setPreviewNotice(
                          `Store checkout isn’t active in this preview build yet. Once ${store} billing is connected, this opens ${store} checkout.`,
                        )
                      }
                      fullWidth
                    />
                    {previewNotice ? (
                      <Text style={[TYPOGRAPHY.caption, { color: colors.accent }]}>{previewNotice}</Text>
                    ) : null}
                    <Text style={caption}>
                      {paidPlan === 'pro'
                        ? (prices?.[interval]?.price
                          ? `7 days free, then ${prices[interval].price} per ${interval}. `
                          : '7-day free trial for eligible Pro subscribers. ')
                        : (prices?.[interval]?.price
                          ? `${prices[interval].price} per ${interval}. `
                          : '')}
                      Subscriptions are billed through the App Store or Google Play and can be canceled anytime.{paidPlan === 'pro' ? ' Pro includes up to 15 Cloud AI requests per day.' : ''}
                    </Text>
                  </>
                ) : (
                  <Text style={caption}>
                    {busy ? 'Checking store availability'
                      : !owner
                        ? (paidPlan === 'pro'
                          ? 'Sign in to see store prices and start your 7-day Pro free trial.'
                          : 'Sign in to see store prices and subscribe to Plus.')
                        : 'This billing period is currently unavailable.'}
                  </Text>
                )}
                {billingEnabled && !owner && !busy && (
                  <Button
                    title={paidPlan === 'pro' ? 'Sign in to start 7-day free trial' : 'Sign in to subscribe to Plus'}
                    onPress={() => openScreen('/settings/sync')}
                    fullWidth
                  />
                )}
              </View>
            )}

            {manage && (
              <Button
                title="Manage subscription"
                variant="secondary"
                onPress={() => void Linking.openURL(managementURL)}
                fullWidth
              />
            )}

            {message && (
              <Text accessibilityRole="alert" style={[TYPOGRAPHY.body, secondary]}>{message}</Text>
            )}
          </View>
        </EntranceReveal>

        <EntranceReveal delay={270} offsetY={12} duration={360} reducedMotion={reducedMotion}>
          <View style={styles.footerBlock}>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="Email support at pochette.finance@gmail.com"
              hitSlop={6}
              onPress={() => void Linking.openURL('mailto:pochette.finance@gmail.com')}
              style={({ pressed }) => [styles.supportRow, pressed && { opacity: 0.6 }]}
            >
              <Mail size={13} color={colors.textTertiary} strokeWidth={2} />
              <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                Need help? <Text style={{ color: colors.textSecondary }}>pochette.finance@gmail.com</Text>
              </Text>
            </Pressable>

            <View style={styles.footer}>
              {footerLinks.map((item, idx) => (
                <View key={item.key} style={styles.footerItem}>
                  {idx > 0 && <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>·</Text>}
                  <Pressable
                    accessibilityRole="link"
                    disabled={item.disabled}
                    hitSlop={8}
                    onPress={item.onPress}
                    style={({ pressed }) => [styles.footerLink, pressed && { opacity: 0.55 }]}
                  >
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>{item.label}</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          </View>
        </EntranceReveal>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: 540, alignSelf: 'center', gap: 20, paddingTop: 12, paddingBottom: 28 },
  actionsGroup: { gap: 20 },
  section: { gap: 10 },
  footerBlock: { alignItems: 'center', gap: 8, paddingTop: 6 },
  supportRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  footerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  footerLink: {
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
});