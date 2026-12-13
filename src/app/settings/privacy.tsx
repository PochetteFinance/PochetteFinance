import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/Typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, ShieldCheck } from 'lucide-react-native';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { useResponsive, safeGoBack } from '@/hooks/useResponsive';
import { ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';

const POLICY_SECTIONS = [
  {
    title: 'Data on your device',
    body: 'Pochette saves your ledger on your device, or in your browser on the web. You can track your finances offline without creating an account or connecting a bank.',
  },
  {
    title: 'Advertising and tracking',
    body: 'Pochette does not use advertising or behavioral tracking. We do not sell your financial data or share it for marketing.',
  },
  {
    title: 'App Lock and display privacy',
    body: 'You can lock Pochette with a PIN and use biometrics on supported devices. Your device verifies your face or fingerprint and shares only the verification result with Pochette. You can also hide balances and omit amounts from notifications.',
  },
  {
    title: 'Cloud Sync',
    body: 'Cloud Sync is optional. When you sign in and sync, Pochette uploads your ledger to your cloud account so you can access it across mobile and web. In App Settings, you can clear only this device, reset all cloud and local data across every device to start fresh, or permanently delete your account and all cloud records.',
  },
  {
    title: 'AI assistant and dictation',
    body: 'Pochette Voice and the in-app microphone work on your device. Dictated questions stay local, even after editing. If you turn on Cloud AI, the configured AI service receives typed questions and a financial summary. Cloud AI with ledger access also shares financial history, including merchant names and amounts.',
  },
  {
    title: 'Online exchange rates',
    body: 'When you ask Pochette to fetch exchange rates, the request uses currency codes. It does not include your balances or transactions.',
  },
  {
    title: 'Backups and exports',
    body: 'You can export your records as a CSV or create a full backup. Use a password to protect backups you store or share outside your device.',
  },
] as const;

export default function PrivacyPolicyScreen() {
  const { colors } = useTheme();
  const { isDesktop } = useResponsive();
  const desktopContentStyle = useDesktopContentStyle(860);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      {isDesktop ? (
        <ResponsiveHeader title="Privacy Policy" backFallback="/settings" maxWidth={860} />
      ) : (
        <View style={[styles.navBar, { borderBottomColor: colors.hairline }]}>
          <Pressable
            onPress={() => safeGoBack('/settings')}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={styles.backBtn}
          >
            <ArrowLeft size={22} color={colors.textPrimary} strokeWidth={1.9} />
          </Pressable>
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Privacy Policy</Text>
          <View style={styles.navSpacer} />
        </View>
      )}

      <ScrollView
        contentContainerStyle={[styles.content, desktopContentStyle]}
        showsVerticalScrollIndicator={isDesktop}
      >
        <View style={[styles.heroCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.iconBadge, { backgroundColor: colors.accentSoft }]}>
            <ShieldCheck size={22} color={colors.accent} strokeWidth={1.9} />
          </View>
          <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary, marginTop: SPACING.sm }]}>
            Your data in Pochette
          </Text>
          <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, marginTop: 4 }]}>
            Effective Date: December 2026 · Pochette Personal Finance
          </Text>
        </View>

        {POLICY_SECTIONS.map((sec) => (
          <View
            key={sec.title}
            style={[styles.sectionCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>{sec.title}</Text>
            <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary, marginTop: SPACING.xs }]}>
              {sec.body}
            </Text>
          </View>
        ))}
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
    paddingHorizontal: SPACING.sm,
    height: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navSpacer: { width: 44 },
  content: {
    padding: SPACING.md,
    paddingBottom: 48,
    gap: SPACING.sm,
  },
  heroCard: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.lg,
    marginBottom: SPACING.xs,
  },
  iconBadge: {
    width: 44,
    height: 44,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionCard: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.md,
  },
});
