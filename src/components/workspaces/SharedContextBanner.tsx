import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { AlertTriangle, Scale, Settings, Users } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';

export interface SharedContextBannerProps {
  compact?: boolean;
  onPressSwitch?: () => void;
}

/**
 * Calm, unobtrusive banner shown whenever the user is viewing or recording inside
 * a Shared Pochette — prevents accidental personal-vs-shared mix-ups and surfaces
 * read-only downgrade notices clearly with actionable paths.
 */
export function SharedContextBanner({ compact = false, onPressSwitch }: SharedContextBannerProps) {
  const { colors } = useTheme();
  const activeWorkspace = useWorkspaceStore((s) => s.getActiveWorkspace());
  const access = useWorkspaceStore((s) => s.getActiveWorkspaceAccess());

  if (activeWorkspace.isPersonal) return null;

  if (compact) {
    return (
      <Pressable
        onPress={() => {
          haptics.selection();
          onPressSwitch?.();
        }}
        accessibilityRole="button"
        accessibilityLabel={`Recording in shared workspace ${activeWorkspace.name}`}
        style={[
          styles.compactPill,
          {
            backgroundColor: access.isReadOnly ? colors.warningSoft : colors.accentSoft,
            borderColor: access.isReadOnly ? colors.warning : colors.accent,
          },
        ]}
      >
        <Users
          size={13}
          color={access.isReadOnly ? colors.warning : colors.accent}
          strokeWidth={2}
        />
        <Text
          style={[
            TYPOGRAPHY.caption,
            {
              color: access.isReadOnly ? colors.warning : colors.accent,
              fontWeight: '600',
              flexShrink: 1,
            },
          ]}
          numberOfLines={1}
        >
          Shared: {activeWorkspace.name}
          {access.isReadOnly ? ' (Read-only)' : ''}
        </Text>
      </Pressable>
    );
  }

  return (
    <View style={styles.stack}>
      <View
        style={[
          styles.bar,
          { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
        ]}
      >
        <View style={styles.barLeft}>
          <Users size={15} color={colors.accent} strokeWidth={2} />
          <View style={styles.barCopy}>
            <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]} numberOfLines={1}>
              {activeWorkspace.name}
            </Text>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
              {activeWorkspace.memberCount} {activeWorkspace.memberCount === 1 ? 'member' : 'members'}
              {access.role ? `, ${access.role}` : ''}
            </Text>
          </View>
        </View>

        <View style={styles.barActions}>
          <Pressable
            onPress={() => {
              haptics.selection();
              router.push(`/workspaces/${activeWorkspace.id}/splits` as never);
            }}
            accessibilityRole="button"
            accessibilityLabel="Balances and splits"
            style={({ pressed }) => [
              styles.actionPill,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                opacity: pressed ? 0.72 : 1,
              },
            ]}
          >
            <Scale size={14} color={colors.textPrimary} strokeWidth={1.9} />
            <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '600' }]}>
              Splits
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              haptics.selection();
              router.push(`/workspaces/${activeWorkspace.id}/settings` as never);
            }}
            accessibilityRole="button"
            accessibilityLabel="Shared Pochette settings"
            style={({ pressed }) => [
              styles.iconBtn,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                opacity: pressed ? 0.72 : 1,
              },
            ]}
          >
            <Settings size={15} color={colors.textPrimary} strokeWidth={1.9} />
          </Pressable>
        </View>
      </View>

      {access.isReadOnly && access.readOnlyMessage ? (
        <View
          style={[
            styles.readOnlyBox,
            { backgroundColor: colors.warningSoft, borderColor: colors.warning },
          ]}
        >
          <AlertTriangle size={15} color={colors.warning} strokeWidth={2} />
          <Text style={[TYPOGRAPHY.caption, { color: colors.warning, flex: 1, lineHeight: 17 }]}>
            {access.readOnlyMessage}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: SPACING.xs,
    marginBottom: SPACING.sm,
  },
  compactPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignSelf: 'flex-start',
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  barLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  barCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  barActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  readOnlyBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 9,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
