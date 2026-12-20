import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/Typography';
import { ContactLink } from '@/components/ContactLink';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, FileText } from 'lucide-react-native';
import { LEGAL_EFFECTIVE_DATE, TERMS_SECTIONS } from '@/constants/legal';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { useResponsive, safeGoBack } from '@/hooks/useResponsive';
import { ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';

export default function TermsOfServiceScreen() {
  const { colors } = useTheme();
  const { isDesktop } = useResponsive();
  const desktopContentStyle = useDesktopContentStyle(860);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      {isDesktop ? (
        <ResponsiveHeader title="Terms & Conditions" backFallback="/settings" maxWidth={860} />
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
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
            Terms & Conditions
          </Text>
          <View style={styles.navSpacer} />
        </View>
      )}

      <ScrollView
        contentContainerStyle={[styles.content, desktopContentStyle]}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={[styles.heroCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <View style={[styles.iconBadge, { backgroundColor: colors.accentSoft }]}>
            <FileText size={22} color={colors.accent} strokeWidth={1.9} />
          </View>
          <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary, marginTop: SPACING.sm }]}>
            Pochette Terms & Conditions
          </Text>
          <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, marginTop: 4 }]}>
            Effective Date: {LEGAL_EFFECTIVE_DATE} · Pochette Personal Finance
          </Text>
        </View>

        {TERMS_SECTIONS.map((sec) => (
          <View
            key={sec.title}
            style={[
              styles.sectionCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>{sec.title}</Text>
            <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary, marginTop: SPACING.xs }]}>
              {sec.body}
            </Text>
          </View>
        ))}
        <View style={[styles.sectionCard, { backgroundColor: colors.surface, borderColor: colors.border, gap: SPACING.xs }]}>
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Questions about these terms</Text>
          <ContactLink address="support" subject="Pochette terms question" />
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
