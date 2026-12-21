import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Bug,
  CheckCircle2,
  ChevronRight,
  LifeBuoy,
  Lightbulb,
  Lock,
  Mail,
  Send,
  Share2,
  Shield,
  UserCheck,
  type LucideIcon,
} from 'lucide-react-native';
import { Text, TextInput } from '@/components/Typography';
import { AccentSwitch, Button } from '@/components/ui';
import { ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
import { contactHref, POCHETTE_EMAIL, type ContactAddress } from '@/constants/contact';
import { safeGoBack, useResponsive } from '@/hooks/useResponsive';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import { openScreen } from '@/utils/openScreen';

type SupportTopicId = 'bug' | 'feature' | 'account' | 'general' | 'privacy' | 'security';

interface SupportTopic {
  id: SupportTopicId;
  label: string;
  address: ContactAddress;
  defaultSubject: string;
  placeholder: string;
  icon: LucideIcon;
}

const SUPPORT_TOPICS: SupportTopic[] = [
  {
    id: 'bug',
    label: 'Bug report',
    address: 'support',
    defaultSubject: 'Pochette bug report',
    placeholder: 'What happened, which screen were you on, and what did you expect?',
    icon: Bug,
  },
  {
    id: 'feature',
    label: 'Feature idea',
    address: 'support',
    defaultSubject: 'Pochette feature request',
    placeholder: 'Describe the feature or improvement you would like to see.',
    icon: Lightbulb,
  },
  {
    id: 'account',
    label: 'Account & sync',
    address: 'support',
    defaultSubject: 'Pochette account & sync support',
    placeholder: 'Tell us about the sign-in, membership, or sync issue you ran into.',
    icon: UserCheck,
  },
  {
    id: 'general',
    label: 'General',
    address: 'hello',
    defaultSubject: 'Pochette general inquiry',
    placeholder: 'Ask a question or share anything else with our team.',
    icon: Mail,
  },
  {
    id: 'privacy',
    label: 'Privacy',
    address: 'privacy',
    defaultSubject: 'Pochette privacy inquiry',
    placeholder: 'Ask about your data, privacy settings, or deletion requests.',
    icon: Lock,
  },
  {
    id: 'security',
    label: 'Security',
    address: 'security',
    defaultSubject: 'Pochette security report',
    placeholder: 'Share details of the security issue you discovered.',
    icon: Shield,
  },
];

interface ContactDirectoryItem {
  address: ContactAddress;
  title: string;
  description: string;
  subject: string;
  icon: LucideIcon;
}

const CONTACT_DIRECTORY: ContactDirectoryItem[] = [
  {
    address: 'support',
    title: 'Support & bug reports',
    description: 'Help with the app, bugs, and feature feedback',
    subject: 'Pochette support',
    icon: LifeBuoy,
  },
  {
    address: 'hello',
    title: 'General inquiries',
    description: 'Questions, press, and partnerships',
    subject: 'Pochette general inquiry',
    icon: Mail,
  },
  {
    address: 'privacy',
    title: 'Privacy & data requests',
    description: 'Data access, export, or account deletion',
    subject: 'Pochette privacy inquiry',
    icon: Lock,
  },
  {
    address: 'security',
    title: 'Security reports',
    description: 'Report a vulnerability or security concern',
    subject: 'Pochette security report',
    icon: Shield,
  },
];

export default function SupportScreen() {
  const { colors } = useTheme();
  const { isDesktop } = useResponsive();
  const desktopContentStyle = useDesktopContentStyle(860);

  const [selectedTopicId, setSelectedTopicId] = useState<SupportTopicId>('bug');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [includeDiagnostics, setIncludeDiagnostics] = useState(true);
  const [status, setStatus] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const activeTopic = useMemo(
    () => SUPPORT_TOPICS.find((t) => t.id === selectedTopicId) ?? SUPPORT_TOPICS[0],
    [selectedTopicId],
  );

  const version = Constants.expoConfig?.version ?? '1.0.0';
  const sdkVersion = Constants.expoConfig?.sdkVersion ?? '58';
  const platformLabel =
    Platform.OS === 'web'
      ? 'Web'
      : `${Platform.OS === 'ios' ? 'iOS' : 'Android'} ${String(Platform.Version ?? '')}`.trim();
  const storageEngine = Platform.OS === 'web' ? 'Web LocalStorage' : 'SQLite (WAL Mode)';

  const buildEmailContent = () => {
    const finalSubject = subject.trim() || activeTopic.defaultSubject;
    const trimmedMessage = message.trim();
    const parts: string[] = [];

    if (trimmedMessage) {
      parts.push(trimmedMessage);
    }

    if (includeDiagnostics) {
      parts.push(
        [
          '---',
          'Diagnostics (no financial data):',
          `Topic: ${activeTopic.label}`,
          `App Version: ${version}`,
          `Platform: ${platformLabel}`,
          `Expo SDK: ${sdkVersion}`,
          `Storage: ${storageEngine}`,
        ].join('\n'),
      );
    }

    return {
      address: activeTopic.address,
      email: POCHETTE_EMAIL[activeTopic.address],
      subject: finalSubject,
      body: parts.join('\n\n'),
    };
  };

  const handleSendEmail = async () => {
    if (!message.trim()) {
      haptics.warning();
      setStatus({
        kind: 'error',
        text: 'Please add a short description before opening your email app.',
      });
      return;
    }

    setSubmitting(true);
    setStatus(null);
    const { address, email, subject: mailSubject, body } = buildEmailContent();
    const href = contactHref(address, mailSubject, body);

    try {
      await Linking.openURL(href);
      haptics.success();
      setStatus({
        kind: 'success',
        text: `Opening your email app addressed to ${email}.`,
      });
    } catch {
      haptics.error();
      setStatus({
        kind: 'error',
        text: `Could not open an email app automatically. You can share the report below or email ${email} directly.`,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleShareDraft = async () => {
    const { email, subject: mailSubject, body } = buildEmailContent();
    const draft = [`To: ${email}`, `Subject: ${mailSubject}`, '', body].filter(Boolean).join('\n');
    try {
      await Share.share({
        title: mailSubject,
        message: draft,
      });
    } catch {
      // User cancelled or share unavailable
    }
  };

  const handleOpenDirectEmail = async (address: ContactAddress, mailSubject: string) => {
    haptics.selection();
    const email = POCHETTE_EMAIL[address];
    try {
      await Linking.openURL(contactHref(address, mailSubject));
    } catch {
      setStatus({
        kind: 'error',
        text: `Could not open your email app. Please reach us directly at ${email}.`,
      });
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      {isDesktop ? (
        <ResponsiveHeader title="Support" backFallback="/(tabs)/more" maxWidth={860} />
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
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Support</Text>
          <View style={styles.navSpacer} />
        </View>
      )}

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[styles.content, desktopContentStyle]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Intro Card */}
          <View style={[styles.heroCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={[styles.iconBox, { backgroundColor: colors.accentSoft }]}>
              <LifeBuoy size={21} color={colors.accent} strokeWidth={1.9} />
            </View>
            <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary, marginTop: SPACING.sm }]}>
              How can we help?
            </Text>
            <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, marginTop: 4 }]}>
              Report a bug, suggest an improvement, or email our team directly at{' '}
              <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>
                {POCHETTE_EMAIL.support}
              </Text>
              .
            </Text>
          </View>

          {/* Report Form */}
          <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
            Send a Report or Message
          </Text>
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, marginBottom: SPACING.xs }]}>
              Topic
            </Text>
            <View style={styles.topicGrid}>
              {[0, 2, 4].map((rowStart) => (
                <View key={rowStart} style={styles.topicRow}>
                  {SUPPORT_TOPICS.slice(rowStart, rowStart + 2).map((topic) => {
                    const selected = topic.id === selectedTopicId;
                    const IconComp = topic.icon;
                    return (
                      <Pressable
                        key={topic.id}
                        onPress={() => {
                          haptics.selection();
                          setSelectedTopicId(topic.id);
                          setStatus(null);
                        }}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        style={({ pressed }) => [
                          styles.topicTile,
                          {
                            backgroundColor: selected ? colors.accentSoft : colors.surfaceSubtle,
                            borderColor: selected ? colors.accent : colors.border,
                            opacity: pressed ? 0.8 : 1,
                          },
                        ]}
                      >
                        <View
                          style={[
                            styles.topicIconWrap,
                            {
                              backgroundColor: selected
                                ? colors.accent
                                : colors.surface,
                            },
                          ]}
                        >
                          <IconComp
                            size={14}
                            color={selected ? colors.onAccent : colors.textSecondary}
                            strokeWidth={2}
                          />
                        </View>
                        <Text
                          style={[
                            TYPOGRAPHY.subheadline,
                            {
                              color: selected ? colors.accent : colors.textPrimary,
                              fontWeight: selected ? '700' : '500',
                              flex: 1,
                            },
                          ]}
                          numberOfLines={1}
                        >
                          {topic.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>
                Subject <Text style={{ color: colors.textTertiary }}>(optional)</Text>
              </Text>
              <TextInput
                value={subject}
                onChangeText={setSubject}
                placeholder={activeTopic.defaultSubject}
                placeholderTextColor={colors.textTertiary}
                returnKeyType="next"
                style={[
                  styles.input,
                  {
                    color: colors.textPrimary,
                    backgroundColor: colors.surfaceSubtle,
                    borderColor: colors.border,
                  },
                ]}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>Details</Text>
              <TextInput
                value={message}
                onChangeText={(text) => {
                  setMessage(text);
                  if (status?.kind === 'error') setStatus(null);
                }}
                placeholder={activeTopic.placeholder}
                placeholderTextColor={colors.textTertiary}
                multiline
                textAlignVertical="top"
                style={[
                  styles.input,
                  styles.textArea,
                  {
                    color: colors.textPrimary,
                    backgroundColor: colors.surfaceSubtle,
                    borderColor: colors.border,
                  },
                ]}
              />
            </View>

            <View style={[styles.divider, { backgroundColor: colors.hairline }]} />

            <View style={styles.toggleRow}>
              <View style={styles.toggleCopy}>
                <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                  Include device details
                </Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                  App v{version} · {platformLabel} · No financial data is included
                </Text>
              </View>
              <AccentSwitch
                value={includeDiagnostics}
                onValueChange={(val) => {
                  haptics.selection();
                  setIncludeDiagnostics(val);
                }}
                accessibilityLabel="Include device details"
              />
            </View>

            {status ? (
              <View
                style={[
                  styles.statusBox,
                  {
                    backgroundColor:
                      status.kind === 'success' ? colors.accentSoft : colors.expenseSoft,
                  },
                ]}
              >
                {status.kind === 'success' ? (
                  <CheckCircle2 size={16} color={colors.accent} strokeWidth={2} />
                ) : (
                  <AlertCircle size={16} color={colors.expense} strokeWidth={2} />
                )}
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    {
                      color: status.kind === 'success' ? colors.textPrimary : colors.expense,
                      flex: 1,
                    },
                  ]}
                >
                  {status.text}
                </Text>
              </View>
            ) : null}

            <View style={styles.actions}>
              <Button
                title="Send via email"
                fullWidth
                size="md"
                loading={submitting}
                leftElement={<Send size={16} color={colors.onAccent} strokeWidth={2} />}
                onPress={handleSendEmail}
              />
              <Button
                title="Share draft"
                variant="secondary"
                fullWidth
                size="md"
                leftElement={<Share2 size={16} color={colors.textPrimary} strokeWidth={2} />}
                onPress={handleShareDraft}
              />
            </View>

            <Text style={[TYPOGRAPHY.caption, styles.recipientHint, { color: colors.textTertiary }]}>
              Sends to {POCHETTE_EMAIL[activeTopic.address]}
            </Text>
          </View>

          {/* Direct Contact Emails */}
          <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
            Contact Emails
          </Text>
          <View style={[styles.groupCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {CONTACT_DIRECTORY.map((item, idx) => {
              const IconComp = item.icon;
              const isLast = idx === CONTACT_DIRECTORY.length - 1;
              return (
                <React.Fragment key={item.title}>
                  <Pressable
                    onPress={() => handleOpenDirectEmail(item.address, item.subject)}
                    accessibilityRole="link"
                    accessibilityLabel={`${item.title}, ${POCHETTE_EMAIL[item.address]}`}
                    style={({ pressed }) => [
                      styles.row,
                      pressed && { backgroundColor: colors.surfacePressed },
                    ]}
                  >
                    <View
                      style={[
                        styles.rowIconBox,
                        { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                      ]}
                    >
                      <IconComp size={18} color={colors.textPrimary} strokeWidth={1.85} />
                    </View>
                    <View style={styles.rowCopy}>
                      <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                        {item.title}
                      </Text>
                      <Text
                        style={[TYPOGRAPHY.subheadline, { color: colors.accent, fontWeight: '500' }]}
                        selectable
                      >
                        {POCHETTE_EMAIL[item.address]}
                      </Text>
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                        {item.description}
                      </Text>
                    </View>
                    <ChevronRight size={18} color={colors.textTertiary} strokeWidth={1.8} />
                  </Pressable>
                  {!isLast && <View style={[styles.rowDivider, { backgroundColor: colors.hairline }]} />}
                </React.Fragment>
              );
            })}
          </View>

          {/* Help & Guide Shortcut */}
          <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
            Resources
          </Text>
          <View style={[styles.groupCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Pressable
              onPress={() => {
                haptics.selection();
                openScreen('/settings/help' as never);
              }}
              accessibilityRole="button"
              accessibilityLabel="Help and Guide"
              style={({ pressed }) => [
                styles.row,
                pressed && { backgroundColor: colors.surfacePressed },
              ]}
            >
              <View
                style={[
                  styles.rowIconBox,
                  { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                ]}
              >
                <BookOpen size={18} color={colors.textPrimary} strokeWidth={1.85} />
              </View>
              <View style={styles.rowCopy}>
                <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                  Help & Guide
                </Text>
                <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                  Accounting rules, multi-currency & offline backups
                </Text>
              </View>
              <ChevronRight size={18} color={colors.textTertiary} strokeWidth={1.8} />
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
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
    paddingBottom: 56,
  },
  heroCard: {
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
  sectionLabel: {
    marginTop: SPACING.lg,
    marginBottom: SPACING.xs,
    marginLeft: SPACING.xxs,
  },
  card: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.md,
  },
  topicGrid: {
    gap: SPACING.xs,
  },
  topicRow: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  topicTile: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 10,
    minHeight: 48,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  topicIconWrap: {
    width: 26,
    height: 26,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldGroup: {
    marginTop: SPACING.md,
    gap: 6,
  },
  input: {
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 11,
    fontSize: 15,
    minHeight: 46,
  },
  textArea: {
    minHeight: 124,
    paddingTop: 12,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: SPACING.md,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  toggleCopy: {
    flex: 1,
    gap: 2,
  },
  statusBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: SPACING.md,
    padding: SPACING.sm,
    borderRadius: RADII.md,
  },
  actions: {
    marginTop: SPACING.md,
    gap: SPACING.xs,
  },
  recipientHint: {
    textAlign: 'center',
    marginTop: SPACING.xs,
  },
  groupCard: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: 14,
    gap: SPACING.sm,
    minHeight: 62,
  },
  rowIconBox: {
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowCopy: {
    flex: 1,
    gap: 2,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 64,
  },
});
