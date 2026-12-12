import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/Typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowLeft, ShieldCheck } from 'lucide-react-native';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';

const POLICY_SECTIONS = [
  {
    title: '1. Offline-First Local Ownership',
    body: 'Pochette is architected so your financial ledger lives directly on your device in a local SQLite database (or local browser storage on Web preview). You never need to create an account, sign in, or connect a bank to track your finances.',
  },
  {
    title: '2. Zero Ads, Zero Trackers, Zero Data Resale',
    body: 'Pochette contains no advertising SDKs, no behavioral analytics trackers, no third-party telemetry, and no data brokers. Your spending patterns, balances, merchants, and notes are never sold, monetized, or shared for marketing.',
  },
  {
    title: '3. Device Security & Privacy Controls',
    body: 'When you enable App Lock, your 6-digit PIN is salted and hashed using iterated SHA-256 and stored in iOS Keychain or Android Keystore via Expo SecureStore. Biometric authentication (Face ID, Touch ID, or Android Biometrics) is handled directly by your operating system — Pochette never accesses raw biometric templates. You can also mask balances across screens and strip financial amounts from lock-screen notifications.',
  },
  {
    title: '4. Optional Cloud Sync',
    body: 'Cloud Sync is disabled by default. If you choose to configure and sign in to Supabase Cloud Sync, your financial records are transmitted over HTTPS/TLS to your configured Supabase project and isolated to your authenticated user ID via PostgreSQL Row-Level Security (RLS). You can sign out or export and wipe your local data at any time.',
  },
  {
    title: '5. Optional AI Financial Assistant',
    body: 'Pochette’s built-in Financial Assistant runs 100% offline on your device by default using deterministic calculations. External Cloud AI is strictly opt-in and requires your explicit consent. Dictation may send audio to your device or browser speech provider. You can edit the transcript before sending. With Cloud AI enabled, your question and a financial summary are sent through your configured proxy. If you enable ledger access, the built-in proxy also receives your financial history, including merchant names and amounts . The assistant omits private notes and credentials and has no permission to modify your ledger.',
  },
  {
    title: '6. Optional Online Exchange Rates',
    body: 'Exchange rates are managed manually by default and stored locally. Only when you explicitly tap "Fetch Online Rates" does the app issue a single HTTPS request for public currency exchange rates. No personal or financial transaction data is included in that request.',
  },
  {
    title: '7. Backups & Data Portability',
    body: 'You retain full portability of your records at all times via standard CSV exports and complete JSON backups. We strongly recommend setting a backup encryption password whenever storing or sharing backup files outside your device.',
  },
] as const;

export default function PrivacyPolicyScreen() {
  const { colors } = useTheme();
  const router = useRouter();

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={[styles.navBar, { borderBottomColor: colors.hairline }]}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={styles.backBtn}
        >
          <ArrowLeft size={22} color={colors.textPrimary} strokeWidth={1.9} />
        </Pressable>
        <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Privacy Policy</Text>
        <View style={styles.navSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={[styles.heroCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.iconBadge, { backgroundColor: colors.accentSoft }]}>
            <ShieldCheck size={22} color={colors.accent} strokeWidth={1.9} />
          </View>
          <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary, marginTop: SPACING.sm }]}>
            Private by Architecture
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
