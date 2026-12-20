import React from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/Typography';
import { ContactLink } from '@/components/ContactLink';
import { SafeAreaView } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { ArrowLeft, BookOpen, Calculator, Car, Coins, Shield } from 'lucide-react-native';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { useResponsive, safeGoBack } from '@/hooks/useResponsive';
import { ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';

const GUIDE_CARDS = [
  {
    icon: Calculator,
    title: 'How Accounting & Net Worth Work',
    body: 'Every balance is computed in exact integer minor units to prevent floating-point drift. Transfers between accounts (including credit card repayments) move balances without double-counting as expenses or income. Opening balances and manual balance adjustments never distort your spending or income charts.',
  },
  {
    icon: Coins,
    title: 'Multi-Currency & Historical Rates',
    body: 'Transactions lock in the exchange rate active when they occurred so past reports never rewrite themselves if a rate changes later. Current Net Worth always values live account balances using your latest exchange rates. Pochette never invents or hardcodes exchange rates — if a rate is missing, it tells you honestly.',
  },
  {
    icon: Car,
    title: 'Vehicle Efficiency & Cost per km',
    body: 'Fuel efficiency (L/100km) is calculated strictly from consecutive full-tank fuel logs with increasing odometer readings so partial fills never distort your numbers. Cost per km uses your total tracked vehicle spending over the logged odometer span.',
  },
  {
    icon: Shield,
    title: 'Offline First & Backups',
    body: 'Pochette works completely offline with zero account required. Use Settings → Backup & Export to save encrypted JSON backups or CSV spreadsheets anytime, or connect optional Supabase Cloud Sync.',
  },
] as const;

export default function HelpScreen() {
  const { colors } = useTheme();
  const { isDesktop } = useResponsive();
  const desktopContentStyle = useDesktopContentStyle(860);
  const version = Constants.expoConfig?.version ?? '1.0.0';
  const sdkVersion = Constants.expoConfig?.sdkVersion ?? '58';

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      {isDesktop ? (
        <ResponsiveHeader title="Help & Guide" backFallback="/settings" maxWidth={860} />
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
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Help & Guide</Text>
          <View style={styles.navSpacer} />
        </View>
      )}

      <ScrollView
        contentContainerStyle={[styles.content, desktopContentStyle]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.headerCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.iconBox, { backgroundColor: colors.accentSoft }]}>
            <BookOpen size={20} color={colors.accent} strokeWidth={1.9} />
          </View>
          <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary, marginTop: SPACING.sm }]}>
            Financial Integrity Rules
          </Text>
          <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, marginTop: 4 }]}>
            How Pochette keeps every balance, chart, and conversion mathematically transparent.
          </Text>
        </View>

        {GUIDE_CARDS.map((card) => {
          const IconComp = card.icon;
          return (
            <View
              key={card.title}
              style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <View style={styles.cardHeader}>
                <IconComp size={18} color={colors.accent} strokeWidth={1.9} />
                <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary, flex: 1 }]}>
                  {card.title}
                </Text>
              </View>
              <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary, marginTop: SPACING.xs }]}>
                {card.body}
              </Text>
            </View>
          );
        })}

        <View style={[styles.card, styles.contactCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Contact Pochette</Text>
          <ContactLink address="support" subject="Pochette support" label="Email support" />
          <ContactLink address="support" subject="Pochette app feedback" label="Send feedback" />
          <ContactLink address="hello" subject="Pochette general inquiry" label="General inquiries and partnerships" />
          <ContactLink address="privacy" subject="Pochette privacy inquiry" label="Privacy and data requests" />
          <ContactLink address="security" subject="Pochette security report" label="Report a security issue" />
        </View>

        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary, marginBottom: SPACING.xs }]}>
            About Pochette
          </Text>
          <View style={styles.metaRow}>
            <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>App Version</Text>
            <Text style={[TYPOGRAPHY.amountSm, { color: colors.textPrimary }]}>{version}</Text>
          </View>
          <View style={[styles.divider, { backgroundColor: colors.hairline }]} />
          <View style={styles.metaRow}>
            <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>Platform</Text>
            <Text style={[TYPOGRAPHY.amountSm, { color: colors.textPrimary }]}>{Platform.OS}</Text>
          </View>
          <View style={[styles.divider, { backgroundColor: colors.hairline }]} />
          <View style={styles.metaRow}>
            <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>Expo Runtime</Text>
            <Text style={[TYPOGRAPHY.amountSm, { color: colors.textPrimary }]}>SDK {sdkVersion}</Text>
          </View>
          <View style={[styles.divider, { backgroundColor: colors.hairline }]} />
          <View style={styles.metaRow}>
            <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>Storage Engine</Text>
            <Text style={[TYPOGRAPHY.amountSm, { color: colors.textPrimary }]}>
              {Platform.OS === 'web' ? 'Web LocalStorage' : 'SQLite (WAL Mode)'}
            </Text>
          </View>
        </View>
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
  headerCard: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.lg,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.md,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  contactCard: { gap: SPACING.sm },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
});
