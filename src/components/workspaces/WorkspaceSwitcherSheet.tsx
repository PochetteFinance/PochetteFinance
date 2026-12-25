import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import {
  Check,
  Lock,
  Plus,
  Settings,
  Shield,
  Users,
} from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { Badge, BottomSheet, Button, IconBadge } from '@/components/ui';
import { useEntitlements } from '@/membership/access';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useFinanceStore } from '@/store/useFinanceStore';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import type { Workspace } from '@/types/workspaces';

export interface WorkspaceSwitcherSheetProps {
  visible: boolean;
  onClose: () => void;
}

export function WorkspaceSwitcherSheet({ visible, onClose }: WorkspaceSwitcherSheetProps) {
  const { colors } = useTheme();
  const ent = useEntitlements();
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const activeWorkspaceId = useWorkspaceStore((s) => s.activeWorkspaceId);
  const membersByWorkspace = useWorkspaceStore((s) => s.membersByWorkspace);
  const switchWorkspace = useWorkspaceStore((s) => s.switchWorkspace);
  const getWorkspaceAccess = useWorkspaceStore((s) => s.getWorkspaceAccess);
  const syncOwnerId = useFinanceStore((s) => s.settings.syncOwnerId);
  const userEmail = useFinanceStore((s) => s.syncStatus.userEmail);
  const currentUserId = syncOwnerId || userEmail || 'local';

  const personal = workspaces.find((w) => w.isPersonal && !w.deletedAt) ?? null;
  const ownedShared = workspaces.filter(
    (w) =>
      !w.isPersonal &&
      !w.deletedAt &&
      (w.ownerUserId === currentUserId || w.ownerUserId === 'local'),
  );
  const joinedShared = workspaces.filter(
    (w) =>
      !w.isPersonal &&
      !w.deletedAt &&
      w.ownerUserId !== currentUserId &&
      w.ownerUserId !== 'local',
  );

  const handleSelect = async (workspaceId: string) => {
    if (workspaceId === activeWorkspaceId) {
      onClose();
      return;
    }
    haptics.selection();
    onClose();
    await switchWorkspace(workspaceId);
  };

  const handleCreatePress = () => {
    haptics.selection();
    onClose();
    if (!ent.canCreateSharedPochettes) {
      router.push('/settings/membership' as never);
      return;
    }
    router.push('/workspaces/create' as never);
  };

  const renderWorkspaceRow = (ws: Workspace) => {
    const selected = ws.id === activeWorkspaceId;
    const access = getWorkspaceAccess(ws.id, currentUserId);
    const members = (membersByWorkspace[ws.id] ?? []).filter((m) => !m.removedAt);
    const count = Math.max(1, members.length || ws.memberCount);

    return (
      <Pressable
        key={ws.id}
        onPress={() => {
          void handleSelect(ws.id);
        }}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        style={({ pressed }) => [
          styles.row,
          {
            backgroundColor: selected ? colors.surfaceSubtle : 'transparent',
            borderColor: selected ? colors.accent : colors.border,
            opacity: pressed ? 0.78 : 1,
          },
        ]}
      >
        <IconBadge
          name={ws.icon}
          size={38}
          iconSize={17}
          color={selected ? colors.accent : colors.textPrimary}
          backgroundColor={selected ? colors.accentSoft : colors.surfaceSubtle}
        />

        <View style={styles.rowCopy}>
          <View style={styles.rowTitleLine}>
            <Text
              style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, flexShrink: 1 }]}
              numberOfLines={1}
            >
              {ws.name}
            </Text>
            {access.isReadOnly ? <Badge label="Read-only" tone="warning" /> : null}
          </View>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]} numberOfLines={1}>
            {ws.isPersonal
              ? 'Private to you'
              : `${count} ${count === 1 ? 'member' : 'members'}, ${ws.baseCurrency}`}
          </Text>
        </View>

        {/* Member initials stack for shared workspaces */}
        {!ws.isPersonal && members.length > 0 ? (
          <View style={styles.avatarStack}>
            {members.slice(0, 3).map((m, idx) => (
              <View
                key={m.id}
                style={[
                  styles.avatarCircle,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderColor: colors.border,
                    marginLeft: idx > 0 ? -8 : 0,
                  },
                ]}
              >
                <Text style={[styles.avatarText, { color: colors.textPrimary }]}>
                  {m.avatarInitials}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {!ws.isPersonal ? (
          <Pressable
            onPress={() => {
              haptics.selection();
              onClose();
              router.push(`/workspaces/${ws.id}/settings` as never);
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Settings for ${ws.name}`}
            style={[styles.gearBtn, { backgroundColor: colors.surfaceSubtle }]}
          >
            <Settings size={15} color={colors.textSecondary} strokeWidth={1.9} />
          </Pressable>
        ) : null}

        {selected ? (
          <View style={[styles.checkDot, { backgroundColor: colors.accent }]}>
            <Check size={12} color="#FFFFFF" strokeWidth={3} />
          </View>
        ) : null}
      </Pressable>
    );
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Pochettes"
      subtitle="Switch between your personal and shared workspaces"
      maxHeightPct={0.82}
      footer={
        <Button
          title={
            ent.canCreateSharedPochettes
              ? 'Create Shared Pochette'
              : 'Unlock Shared Pochettes with Plus'
          }
          variant="primary"
          leftElement={
            ent.canCreateSharedPochettes ? (
              <Plus size={16} color={colors.onAccent} strokeWidth={2.2} />
            ) : (
              <Users size={16} color={colors.onAccent} strokeWidth={2} />
            )
          }
          onPress={handleCreatePress}
          fullWidth
        />
      }
    >
      <View style={styles.body}>
        {personal ? (
          <View style={styles.group}>
            <View style={styles.groupHeader}>
              <Shield size={12} color={colors.textTertiary} />
              <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
                PERSONAL
              </Text>
            </View>
            {renderWorkspaceRow(personal)}
          </View>
        ) : null}

        {ownedShared.length > 0 ? (
          <View style={styles.group}>
            <View style={styles.groupHeader}>
              <Users size={12} color={colors.textTertiary} />
              <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
                OWNED SHARED POCHETTES
              </Text>
            </View>
            {ownedShared.map(renderWorkspaceRow)}
          </View>
        ) : null}

        {joinedShared.length > 0 ? (
          <View style={styles.group}>
            <View style={styles.groupHeader}>
              <Users size={12} color={colors.textTertiary} />
              <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
                JOINED SHARED POCHETTES
              </Text>
            </View>
            {joinedShared.map(renderWorkspaceRow)}
          </View>
        ) : null}

        {ownedShared.length === 0 && joinedShared.length === 0 ? (
          <View
            style={[
              styles.upsellBox,
              { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
            ]}
          >
            <View style={styles.upsellTop}>
              <Users size={17} color={colors.accent} strokeWidth={2} />
              <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                Manage money together
              </Text>
            </View>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 18 }]}>
              Create a Shared Pochette for couples, family, roommates, or trips. Your personal
              Pochette always stays private, and invited members join free without needing a
              subscription.
            </Text>
            {!ent.canCreateSharedPochettes ? (
              <View style={styles.lockHint}>
                <Lock size={12} color={colors.textTertiary} />
                <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                  Included with Pochette Plus (1 shared) and Pro (unlimited, up to 10 members).
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: SPACING.md,
    paddingBottom: SPACING.sm,
  },
  group: {
    gap: SPACING.xs,
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.sm + 2,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  rowCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  rowTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  avatarStack: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 9,
    fontWeight: '700',
  },
  gearBtn: {
    width: 30,
    height: 30,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  upsellBox: {
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.md,
    gap: 6,
  },
  upsellTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  lockHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
});
