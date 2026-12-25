import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import {
  Archive,
  Bell,
  Clock,
  Crown,
  Download,
  LogOut,
  Mail,
  Scale,
  Share2,
  Shield,
  Trash2,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
import {
  AccentSwitch,
  AppDialog,
  Badge,
  BottomSheet,
  Button,
  Card,
  ConfirmDialog,
  Divider,
  EmptyState,
  InputField,
  SegmentedControl,
} from '@/components/ui';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useFinanceStore } from '@/store/useFinanceStore';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import {
  DEFAULT_WORKSPACE_MEMBER_PREFS,
  type WorkspaceMember,
  type WorkspacePermissions,
  type WorkspaceRole,
} from '@/types/workspaces';
import { formatShortDate } from '@/utils/date';
import { haptics } from '@/utils/haptics';
import { showAlert } from '@/utils/alert';
import { safeGoBack } from '@/hooks/useResponsive';

export default function WorkspaceSettingsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const desktopContentStyle = useDesktopContentStyle(820);

  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const membersByWorkspace = useWorkspaceStore((s) => s.membersByWorkspace);
  const invitationsByWorkspace = useWorkspaceStore((s) => s.invitationsByWorkspace);
  const activityByWorkspace = useWorkspaceStore((s) => s.activityByWorkspace);
  const preferencesByWorkspace = useWorkspaceStore((s) => s.preferencesByWorkspace);
  const getWorkspaceAccess = useWorkspaceStore((s) => s.getWorkspaceAccess);
  const updateWorkspace = useWorkspaceStore((s) => s.updateWorkspace);
  const createInvitation = useWorkspaceStore((s) => s.createInvitation);
  const revokeInvitation = useWorkspaceStore((s) => s.revokeInvitation);
  const updateMemberPermissions = useWorkspaceStore((s) => s.updateMemberPermissions);
  const removeMember = useWorkspaceStore((s) => s.removeMember);
  const leaveWorkspace = useWorkspaceStore((s) => s.leaveWorkspace);
  const transferOwnership = useWorkspaceStore((s) => s.transferOwnership);
  const selectActivePlusWorkspace = useWorkspaceStore((s) => s.selectActivePlusWorkspace);
  const archiveWorkspace = useWorkspaceStore((s) => s.archiveWorkspace);
  const deleteWorkspace = useWorkspaceStore((s) => s.deleteWorkspace);
  const updateMemberPreferences = useWorkspaceStore((s) => s.updateMemberPreferences);
  const exportSharedWorkspaceData = useWorkspaceStore((s) => s.exportSharedWorkspaceData);

  const currentUserId = useFinanceStore(
    (s) => s.settings.syncOwnerId || s.syncStatus.userEmail || 'local',
  );

  const workspace = useMemo(
    () => workspaces.find((w) => w.id === id && !w.deletedAt) ?? null,
    [id, workspaces],
  );

  const members = useMemo(
    () => (workspace ? (membersByWorkspace[workspace.id] ?? []).filter((m) => !m.removedAt) : []),
    [membersByWorkspace, workspace],
  );

  const pendingInvites = useMemo(
    () =>
      workspace
        ? (invitationsByWorkspace[workspace.id] ?? []).filter((inv) => inv.status === 'pending')
        : [],
    [invitationsByWorkspace, workspace],
  );

  const activity = useMemo(
    () => (workspace ? (activityByWorkspace[workspace.id] ?? []).slice(0, 20) : []),
    [activityByWorkspace, workspace],
  );

  const access = workspace ? getWorkspaceAccess(workspace.id, currentUserId) : null;
  const prefs = workspace
    ? (preferencesByWorkspace[workspace.id] ?? {
        workspaceId: workspace.id,
        userId: currentUserId,
        ...DEFAULT_WORKSPACE_MEMBER_PREFS,
        updatedAt: '',
      })
    : null;

  // Rename sheet
  const [renameOpen, setRenameOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState('');

  // Invite sheet
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Exclude<WorkspaceRole, 'owner'>>('editor');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [latestShareUrl, setLatestShareUrl] = useState<string | null>(null);

  // Member permission editor sheet (Pro)
  const [permMember, setPermMember] = useState<WorkspaceMember | null>(null);
  const [permRole, setPermRole] = useState<Exclude<WorkspaceRole, 'owner'>>('editor');
  const [permDraft, setPermDraft] = useState<WorkspacePermissions>({
    editOwnTransactionsOnly: false,
    manageAccounts: true,
    manageBudgets: true,
    manageGoals: true,
    exportData: true,
    inviteMembers: false,
  });

  // Destructive confirmation states
  const [removeTarget, setRemoveTarget] = useState<WorkspaceMember | null>(null);
  const [transferTarget, setTransferTarget] = useState<WorkspaceMember | null>(null);
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  if (!workspace || !access || !prefs) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
        <ResponsiveHeader title="Workspace Settings" backFallback="/(tabs)" />
        <View style={styles.emptyWrap}>
          <EmptyState
            icon="layers"
            title="Workspace not found"
            description="This shared Pochette may have been deleted or your access was removed."
            actionLabel="Back to Home"
            onAction={() => safeGoBack('/(tabs)')}
          />
        </View>
      </SafeAreaView>
    );
  }

  const handleInvite = async (shareSheet: boolean) => {
    setInviteBusy(true);
    try {
      const inv = await createInvitation({
        workspaceId: workspace.id,
        invitedEmail: inviteEmail.trim() || null,
        role: inviteRole,
      });
      const url = inv.shareUrl ?? '';
      setLatestShareUrl(url);
      if (shareSheet && url) {
        await Share.share({
          message: `Join "${workspace.name}" on Pochette: ${url}`,
          url,
        });
      }
      haptics.success();
    } catch (err) {
      haptics.error();
      showAlert('Invitation failed', err instanceof Error ? err.message : 'Unable to create invite.');
    } finally {
      setInviteBusy(false);
    }
  };

  const handleExport = async (format: 'json' | 'csv') => {
    try {
      const data = await exportSharedWorkspaceData(workspace.id);
      await Share.share({
        title: `${workspace.name} Export (${format.toUpperCase()})`,
        message: format === 'json' ? data.json : data.csv,
      });
      haptics.success();
    } catch (err) {
      haptics.error();
      showAlert('Export failed', err instanceof Error ? err.message : 'Unable to export data.');
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ResponsiveHeader title={workspace.name} backFallback="/(tabs)" />

      <ScrollView
        contentContainerStyle={[styles.content, desktopContentStyle]}
        showsVerticalScrollIndicator={false}
      >
        {/* Read-only / Downgrade resolution banner */}
        {access.isReadOnly && access.readOnlyMessage ? (
          <Card style={[styles.warningCard, { backgroundColor: colors.warningSoft, borderColor: colors.warning }]}>
            <Text style={[TYPOGRAPHY.callout, { color: colors.warning, fontWeight: '600' }]}>
              Read-only mode
            </Text>
            <Text style={[TYPOGRAPHY.caption, { color: colors.warning, lineHeight: 18 }]}>
              {access.readOnlyMessage}
            </Text>
            {access.restrictedReason === 'owner_downgraded_plus_limit' && access.role === 'owner' ? (
              <Button
                title="Make This My Active Plus Pochette"
                size="sm"
                onPress={async () => {
                  await selectActivePlusWorkspace(workspace.id);
                  haptics.success();
                }}
              />
            ) : null}
            {access.restrictedReason === 'owner_downgraded_free' && access.role === 'owner' ? (
              <Button
                title="Renew Pochette Plus"
                size="sm"
                onPress={() => router.push('/settings/membership' as never)}
              />
            ) : null}
          </Card>
        ) : null}

        {/* Quick Links */}
        <View style={styles.quickStrip}>
          <Button
            title="Balances & Splits"
            variant="secondary"
            size="sm"
            leftElement={<Scale size={15} color={colors.textPrimary} />}
            onPress={() => router.push(`/workspaces/${workspace.id}/splits` as never)}
            style={{ flex: 1 }}
          />
          {access.canInviteMembers ? (
            <Button
              title="Invite Member"
              variant="primary"
              size="sm"
              leftElement={<UserPlus size={15} color={colors.onAccent} />}
              onPress={() => {
                setInviteEmail('');
                setInviteRole('editor');
                setLatestShareUrl(null);
                setInviteOpen(true);
              }}
              style={{ flex: 1 }}
            />
          ) : null}
        </View>

        {/* General Info */}
        <Card style={styles.sectionCard}>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>WORKSPACE</Text>
              <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>{workspace.name}</Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                Base currency: {workspace.baseCurrency}, {members.length} of {access.memberLimit} members
              </Text>
            </View>
            {access.role === 'owner' && !access.isReadOnly ? (
              <Button
                title="Rename"
                size="sm"
                variant="secondary"
                onPress={() => {
                  setNameDraft(workspace.name);
                  setRenameOpen(true);
                }}
              />
            ) : null}
          </View>
        </Card>

        {/* Members & Permissions */}
        <View style={styles.section}>
          <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
            MEMBERS ({members.length})
          </Text>
          <Card padding="none">
            {members.map((m, idx) => {
              const isSelf = m.userId === currentUserId;
              const canEditMember = access.canManageMembers && m.role !== 'owner' && !isSelf;
              return (
                <React.Fragment key={m.id}>
                  <View style={styles.memberRow}>
                    <View
                      style={[
                        styles.avatar,
                        { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                      ]}
                    >
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '700' }]}>
                        {m.avatarInitials}
                      </Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <View style={styles.memberTitleRow}>
                        <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]} numberOfLines={1}>
                          {m.displayName}
                          {isSelf ? ' (You)' : ''}
                        </Text>
                        <Badge
                          label={m.role}
                          tone={m.role === 'owner' ? 'accent' : m.role === 'viewer' ? 'neutral' : 'income'}
                        />
                      </View>
                      {m.email ? (
                        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]} numberOfLines={1}>
                          {m.email}
                        </Text>
                      ) : null}
                    </View>

                    {canEditMember ? (
                      <View style={styles.memberActions}>
                        {access.canConfigurePermissions ? (
                          <Pressable
                            onPress={() => {
                              setPermMember(m);
                              setPermRole(m.role === 'viewer' ? 'viewer' : 'editor');
                              setPermDraft({ ...m.permissions });
                            }}
                            style={[styles.miniIconBtn, { backgroundColor: colors.surfaceSubtle }]}
                            accessibilityLabel={`Permissions for ${m.displayName}`}
                          >
                            <Shield size={14} color={colors.textPrimary} />
                          </Pressable>
                        ) : null}
                        {access.canTransferOwnership ? (
                          <Pressable
                            onPress={() => setTransferTarget(m)}
                            style={[styles.miniIconBtn, { backgroundColor: colors.surfaceSubtle }]}
                            accessibilityLabel={`Transfer ownership to ${m.displayName}`}
                          >
                            <Crown size={14} color={colors.textSecondary} />
                          </Pressable>
                        ) : null}
                        <Pressable
                          onPress={() => setRemoveTarget(m)}
                          style={[styles.miniIconBtn, { backgroundColor: colors.expenseSoft }]}
                          accessibilityLabel={`Remove ${m.displayName}`}
                        >
                          <UserMinus size={14} color={colors.expense} />
                        </Pressable>
                      </View>
                    ) : null}
                  </View>
                  {idx < members.length - 1 ? <Divider inset={56} /> : null}
                </React.Fragment>
              );
            })}
          </Card>
        </View>

        {/* Pending Invitations */}
        {pendingInvites.length > 0 ? (
          <View style={styles.section}>
            <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
              PENDING INVITATIONS ({pendingInvites.length})
            </Text>
            <Card padding="none">
              {pendingInvites.map((inv, idx) => (
                <React.Fragment key={inv.id}>
                  <View style={styles.memberRow}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>
                        {inv.invitedEmail || 'Shareable invite link'}
                      </Text>
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                        {inv.role}, expires {formatShortDate(inv.expiresAt)}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => {
                        haptics.warning();
                        void revokeInvitation(workspace.id, inv.id);
                      }}
                      style={[styles.miniIconBtn, { backgroundColor: colors.expenseSoft }]}
                      accessibilityLabel="Revoke invitation"
                    >
                      <X size={14} color={colors.expense} />
                    </Pressable>
                  </View>
                  {idx < pendingInvites.length - 1 ? <Divider /> : null}
                </React.Fragment>
              ))}
            </Card>
          </View>
        ) : null}

        {/* Collaboration Notification Preferences (Independent per member) */}
        <View style={styles.section}>
          <View style={styles.sectionHeaderInline}>
            <Bell size={13} color={colors.textTertiary} />
            <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
              YOUR NOTIFICATIONS
            </Text>
          </View>
          <Card style={styles.prefsCard}>
            {(
              [
                ['notifyMemberJoined', 'Member joined', 'Notify when someone accepts an invite'],
                ['notifyBudgetLimit', 'Shared budget alerts', 'Notify when a shared budget nears or hits its limit'],
                ['notifyLargeExpense', 'Significant expenses', 'Alert on large shared expenses only'],
                ['notifyRecurringDue', 'Shared recurring bills', 'Reminders for upcoming shared bills'],
                ['notifyGoalMilestone', 'Savings goal milestones', 'Celebrate shared goal progress'],
                ['notifySettlement', 'Settlements recorded', 'Notify when a member logs a settlement'],
              ] as const
            ).map(([key, label, desc], idx) => (
              <React.Fragment key={key}>
                <View style={styles.switchRow}>
                  <View style={{ flex: 1, gap: 1 }}>
                    <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>{label}</Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>{desc}</Text>
                  </View>
                  <AccentSwitch
                    value={prefs[key]}
                    onValueChange={(val) => {
                      void updateMemberPreferences(workspace.id, { [key]: val });
                    }}
                    accessibilityLabel={label}
                  />
                </View>
                {idx < 5 ? <Divider /> : null}
              </React.Fragment>
            ))}
          </Card>
        </View>

        {/* Export Shared Data (available even in read-only downgrade mode) */}
        {access.canExportData ? (
          <Card style={styles.sectionCard}>
            <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>EXPORT</Text>
            <View style={styles.quickStrip}>
              <Button
                title="Export CSV"
                variant="secondary"
                size="sm"
                leftElement={<Download size={14} color={colors.textPrimary} />}
                onPress={() => {
                  void handleExport('csv');
                }}
                style={{ flex: 1 }}
              />
              <Button
                title="Export JSON"
                variant="secondary"
                size="sm"
                leftElement={<Download size={14} color={colors.textPrimary} />}
                onPress={() => {
                  void handleExport('json');
                }}
                style={{ flex: 1 }}
              />
            </View>
          </Card>
        ) : null}

        {/* Activity History (Immutable Audit Feed) */}
        <View style={styles.section}>
          <View style={styles.sectionHeaderInline}>
            <Clock size={13} color={colors.textTertiary} />
            <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
              ACTIVITY HISTORY
            </Text>
          </View>
          <Card padding="none">
            {activity.length === 0 ? (
              <View style={styles.emptyActivity}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                  Important shared actions will appear here.
                </Text>
              </View>
            ) : (
              activity.map((item, idx) => (
                <React.Fragment key={item.id}>
                  <View style={styles.activityRow}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>
                        {item.summary}
                      </Text>
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                        {item.actorName}, {formatShortDate(item.createdAt)}
                      </Text>
                    </View>
                  </View>
                  {idx < activity.length - 1 ? <Divider /> : null}
                </React.Fragment>
              ))
            )}
          </Card>
        </View>

        {/* Lifecycle / Danger Zone */}
        <Card style={styles.sectionCard}>
          {access.role === 'owner' ? (
            <>
              <Button
                title={workspace.status === 'archived' ? 'Restore Workspace' : 'Archive Workspace'}
                variant="secondary"
                leftElement={<Archive size={15} color={colors.textPrimary} />}
                onPress={() => {
                  haptics.selection();
                  void archiveWorkspace(workspace.id, workspace.status !== 'archived');
                }}
                fullWidth
              />
              <Button
                title="Delete Shared Pochette"
                variant="danger"
                leftElement={<Trash2 size={15} color={colors.expense} />}
                onPress={() => {
                  haptics.warning();
                  setConfirmDeleteOpen(true);
                }}
                fullWidth
              />
            </>
          ) : (
            <Button
              title="Leave Shared Pochette"
              variant="danger"
              leftElement={<LogOut size={15} color={colors.expense} />}
              onPress={() => {
                haptics.warning();
                setConfirmLeaveOpen(true);
              }}
              fullWidth
            />
          )}
        </Card>
      </ScrollView>

      {/* Rename Dialog */}
      <AppDialog
        visible={renameOpen}
        onClose={() => setRenameOpen(false)}
        title="Rename Workspace"
      >
        <View style={{ gap: SPACING.md }}>
          <InputField
            label="Name"
            value={nameDraft}
            onChangeText={setNameDraft}
            placeholder="Workspace name"
          />
          <Button
            title="Save"
            onPress={async () => {
              if (!nameDraft.trim()) return;
              await updateWorkspace(workspace.id, { name: nameDraft.trim() });
              haptics.success();
              setRenameOpen(false);
            }}
            fullWidth
          />
        </View>
      </AppDialog>

      {/* Invite Sheet */}
      <BottomSheet
        visible={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite Member"
        subtitle={`Up to ${access.memberLimit} members on this plan`}
      >
        <View style={{ gap: SPACING.md, paddingBottom: SPACING.sm }}>
          <InputField
            label="Email (Optional — leave empty for shareable link)"
            placeholder="member@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            value={inviteEmail}
            onChangeText={setInviteEmail}
          />
          {access.canConfigurePermissions ? (
            <View style={{ gap: 6 }}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                Role (Pro)
              </Text>
              <SegmentedControl
                options={[
                  { value: 'editor', label: 'Editor' },
                  { value: 'viewer', label: 'Viewer' },
                ]}
                value={inviteRole}
                onChange={setInviteRole}
                size="sm"
              />
            </View>
          ) : null}

          <View style={{ gap: SPACING.xs }}>
            {inviteEmail.trim().length > 3 ? (
              <Button
                title="Create & Send Email Invite"
                leftElement={<Mail size={15} color={colors.onAccent} />}
                loading={inviteBusy}
                onPress={() => {
                  void handleInvite(false);
                }}
                fullWidth
              />
            ) : null}
            <Button
              title="Generate & Share Invite Link"
              variant={inviteEmail.trim().length > 3 ? 'secondary' : 'primary'}
              leftElement={
                <Share2
                  size={15}
                  color={inviteEmail.trim().length > 3 ? colors.textPrimary : colors.onAccent}
                />
              }
              loading={inviteBusy}
              onPress={() => {
                void handleInvite(true);
              }}
              fullWidth
            />
          </View>

          {latestShareUrl ? (
            <View style={[styles.linkBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary }]} selectable>
                {latestShareUrl}
              </Text>
            </View>
          ) : null}
        </View>
      </BottomSheet>

      {/* Pro Member Permissions Sheet */}
      <BottomSheet
        visible={permMember !== null}
        onClose={() => setPermMember(null)}
        title={permMember ? `Permissions: ${permMember.displayName}` : 'Permissions'}
        footer={
          <Button
            title="Save Permissions"
            onPress={async () => {
              if (!permMember) return;
              await updateMemberPermissions(workspace.id, permMember.userId, permRole, permDraft);
              haptics.success();
              setPermMember(null);
            }}
            fullWidth
          />
        }
      >
        <View style={{ gap: SPACING.md, paddingBottom: SPACING.sm }}>
          <SegmentedControl
            options={[
              { value: 'editor', label: 'Editor' },
              { value: 'viewer', label: 'Viewer (Read-only)' },
            ]}
            value={permRole}
            onChange={setPermRole}
            size="sm"
          />
          {permRole === 'editor' ? (
            <View style={{ gap: SPACING.sm }}>
              {(
                [
                  ['editOwnTransactionsOnly', 'Edit own transactions only'],
                  ['manageAccounts', 'Manage shared accounts'],
                  ['manageBudgets', 'Manage shared budgets'],
                  ['manageGoals', 'Manage shared savings goals'],
                  ['exportData', 'Export shared data'],
                  ['inviteMembers', 'Allow inviting new members'],
                ] as const
              ).map(([key, label]) => (
                <View key={key} style={styles.switchRow}>
                  <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, flex: 1 }]}>
                    {label}
                  </Text>
                  <AccentSwitch
                    value={permDraft[key]}
                    onValueChange={(v) => setPermDraft((prev) => ({ ...prev, [key]: v }))}
                    accessibilityLabel={label}
                  />
                </View>
              ))}
            </View>
          ) : (
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
              Viewers can inspect all shared balances, charts, budgets, and transactions, but cannot modify records.
            </Text>
          )}
        </View>
      </BottomSheet>

      <ConfirmDialog
        visible={removeTarget !== null}
        title={removeTarget ? `Remove ${removeTarget.displayName}?` : 'Remove Member?'}
        message="They will immediately lose access to this shared Pochette. Historical transactions they created stay preserved."
        confirmLabel="Remove Member"
        destructive
        onCancel={() => setRemoveTarget(null)}
        onConfirm={async () => {
          if (!removeTarget) return;
          const uid = removeTarget.userId;
          setRemoveTarget(null);
          await removeMember(workspace.id, uid);
          haptics.warning();
        }}
      />

      <ConfirmDialog
        visible={transferTarget !== null}
        title={transferTarget ? `Transfer ownership to ${transferTarget.displayName}?` : 'Transfer Ownership?'}
        message="The new owner must have an eligible Plus or Pro subscription. You will remain an Editor in this workspace."
        confirmLabel="Transfer Ownership"
        onCancel={() => setTransferTarget(null)}
        onConfirm={async () => {
          if (!transferTarget) return;
          const uid = transferTarget.userId;
          setTransferTarget(null);
          try {
            await transferOwnership(workspace.id, uid);
            haptics.success();
          } catch (err) {
            haptics.error();
            showAlert('Transfer failed', err instanceof Error ? err.message : 'Unable to transfer ownership.');
          }
        }}
      />

      <ConfirmDialog
        visible={confirmLeaveOpen}
        title={`Leave "${workspace.name}"?`}
        message="Your personal Pochette stays untouched. Historical shared transactions and any recorded split balances remain visible to remaining members."
        confirmLabel="Leave Workspace"
        destructive
        onCancel={() => setConfirmLeaveOpen(false)}
        onConfirm={async () => {
          setConfirmLeaveOpen(false);
          await leaveWorkspace(workspace.id);
          haptics.warning();
          router.replace('/(tabs)');
        }}
      />

      <ConfirmDialog
        visible={confirmDeleteOpen}
        title={`Delete "${workspace.name}"?`}
        message="This permanently removes this shared Pochette and its shared records. Your personal Pochette is unaffected."
        confirmLabel="Delete Workspace"
        destructive
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={async () => {
          setConfirmDeleteOpen(false);
          await deleteWorkspace(workspace.id);
          haptics.warning();
          router.replace('/(tabs)');
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  emptyWrap: { flex: 1, justifyContent: 'center', padding: SPACING.lg },
  content: {
    padding: SPACING.md,
    paddingBottom: 56,
    gap: SPACING.md,
  },
  warningCard: { gap: SPACING.xs },
  quickStrip: { flexDirection: 'row', gap: SPACING.xs },
  section: { gap: SPACING.xs },
  sectionHeaderInline: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 2 },
  sectionCard: { gap: SPACING.sm },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  memberActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  miniIconBtn: {
    width: 32,
    height: 32,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  prefsCard: { gap: SPACING.sm },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm },
  emptyActivity: { padding: SPACING.md, alignItems: 'center' },
  activityRow: { paddingHorizontal: SPACING.md, paddingVertical: 11 },
  linkBox: {
    padding: SPACING.sm,
    borderRadius: RADII.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
