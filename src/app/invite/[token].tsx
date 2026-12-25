import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Check, ShieldCheck, Users } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { ResponsiveHeader } from '@/components/web/DesktopPage';
import { Badge, Button, Card, EmptyState, IconBadge } from '@/components/ui';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useFinanceStore } from '@/store/useFinanceStore';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import { formatShortDate } from '@/utils/date';
import type { WorkspaceInvitationPreview } from '@/types/workspaces';

export default function WorkspaceInviteAcceptScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const { colors } = useTheme();
  const previewInvitation = useWorkspaceStore((s) => s.previewInvitation);
  const acceptInvitation = useWorkspaceStore((s) => s.acceptInvitation);
  const setPendingInviteToken = useWorkspaceStore((s) => s.setPendingInviteToken);
  const userEmail = useFinanceStore((s) => s.syncStatus.userEmail);

  const cleanToken = typeof token === 'string' ? token.trim() : '';
  const [loading, setLoading] = useState(Boolean(cleanToken));
  const [accepting, setAccepting] = useState(false);
  const [preview, setPreview] = useState<WorkspaceInvitationPreview | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(
    cleanToken ? null : 'Invitation link is missing a valid token.',
  );
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!cleanToken) return;
    setPendingInviteToken(cleanToken);
    let cancelled = false;
    void previewInvitation(cleanToken).then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (res.ok && res.preview) {
        setPreview(res.preview);
      } else {
        setErrorMsg(res.error ?? 'This invitation link is invalid or has expired.');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [cleanToken, previewInvitation, setPendingInviteToken]);

  const handleAccept = async () => {
    const cleanToken = typeof token === 'string' ? token.trim() : '';
    if (!cleanToken || accepting) return;

    if (!userEmail) {
      // Preserve pending invitation token through authentication
      setPendingInviteToken(cleanToken);
      router.push('/settings/sync' as never);
      return;
    }

    setAccepting(true);
    setErrorMsg(null);
    try {
      const res = await acceptInvitation(cleanToken);
      if (res.ok) {
        haptics.success();
        setStatusMsg(res.message);
        setTimeout(() => {
          router.replace('/(tabs)');
        }, 700);
      } else {
        haptics.error();
        setErrorMsg(res.message);
      }
    } finally {
      setAccepting(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ResponsiveHeader title="Shared Invitation" backFallback="/(tabs)" />

      <View style={styles.content}>
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.accent} />
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginTop: 10 }]}>
              Verifying invitation...
            </Text>
          </View>
        ) : !preview ? (
          <Card>
            <EmptyState
              icon="layers"
              title="Invitation unavailable"
              description={errorMsg ?? 'This invitation link may have expired or been revoked.'}
              actionLabel="Back to Pochette"
              onAction={() => router.replace('/(tabs)')}
            />
          </Card>
        ) : (
          <Card elevated style={styles.inviteCard}>
            <View style={styles.heroCenter}>
              <IconBadge
                name={preview.workspaceIcon || 'users'}
                size={54}
                iconSize={24}
                color={colors.accent}
                backgroundColor={colors.accentSoft}
              />
              <Badge
                label={preview.status === 'pending' ? `${preview.role} invite` : preview.status}
                tone={preview.status === 'pending' ? 'accent' : 'warning'}
              />
              <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary, textAlign: 'center' }]}>
                {preview.workspaceName}
              </Text>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, textAlign: 'center' }]}>
                {preview.inviterName} invited you to collaborate in this Shared Pochette.
              </Text>
            </View>

            <View style={[styles.infoBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
              <View style={styles.infoRow}>
                <ShieldCheck size={15} color={colors.accent} />
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, flex: 1 }]}>
                  Your personal Pochette stays completely private and separate.
                </Text>
              </View>
              <View style={styles.infoRow}>
                <Users size={15} color={colors.textSecondary} />
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, flex: 1 }]}>
                  No paid subscription is required to join ({preview.memberCount} of {preview.memberLimit} members).
                </Text>
              </View>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                Expires {formatShortDate(preview.expiresAt)}
              </Text>
            </View>

            {errorMsg ? (
              <Text style={[TYPOGRAPHY.caption, { color: colors.expense, textAlign: 'center' }]}>
                {errorMsg}
              </Text>
            ) : null}

            {statusMsg ? (
              <View style={[styles.successPill, { backgroundColor: colors.incomeSoft }]}>
                <Check size={15} color={colors.income} />
                <Text style={[TYPOGRAPHY.callout, { color: colors.income, fontWeight: '600' }]}>
                  {statusMsg}
                </Text>
              </View>
            ) : (
              <View style={styles.actions}>
                <Button
                  title={userEmail ? 'Accept & Join Pochette' : 'Sign In to Accept'}
                  onPress={() => {
                    void handleAccept();
                  }}
                  loading={accepting}
                  disabled={preview.status !== 'pending'}
                  fullWidth
                />
                <Button
                  title="Decline"
                  variant="secondary"
                  onPress={() => {
                    setPendingInviteToken(null);
                    router.replace('/(tabs)');
                  }}
                  fullWidth
                />
              </View>
            )}
          </Card>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    flex: 1,
    padding: SPACING.lg,
    justifyContent: 'center',
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  inviteCard: {
    gap: SPACING.md,
  },
  heroCenter: {
    alignItems: 'center',
    gap: SPACING.xs + 2,
  },
  infoBox: {
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.md,
    gap: 8,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  actions: {
    gap: SPACING.xs,
  },
  successPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: RADII.pill,
  },
});
