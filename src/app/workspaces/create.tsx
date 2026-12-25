import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import {
  Check,
  ChevronDown,
  Lock,
  Mail,
  Share2,
  Users,
} from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
import {
  AccentSwitch,
  Button,
  Card,
  CurrencyPickerDialog,
  IconBadge,
  InputField,
} from '@/components/ui';
import { useEntitlements } from '@/membership/access';
import { useFinanceStore } from '@/store/useFinanceStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import {
  WORKSPACE_TYPE_META,
  type Workspace,
  type WorkspaceType,
} from '@/types/workspaces';
import { parseAmountToMinor } from '@/utils/money';
import { haptics } from '@/utils/haptics';
import { AppIcon } from '@/utils/icons';

const SHARED_TYPES: readonly Exclude<WorkspaceType, 'personal'>[] = [
  'couple',
  'family',
  'trip',
  'household',
  'friends',
  'custom',
];

const WORKSPACE_ICONS = [
  'heart',
  'home',
  'plane',
  'building',
  'gift',
  'layers',
  'piggy-bank',
  'wallet',
  'shopping-cart',
  'utensils',
  'car',
  'target',
] as const;

export default function CreateSharedWorkspaceScreen() {
  const { colors } = useTheme();
  const desktopContentStyle = useDesktopContentStyle(760);
  const ent = useEntitlements();
  const settings = useFinanceStore((s) => s.settings);
  const createSharedWorkspace = useWorkspaceStore((s) => s.createSharedWorkspace);
  const createInvitation = useWorkspaceStore((s) => s.createInvitation);

  const [wsType, setWsType] = useState<Exclude<WorkspaceType, 'personal'>>('couple');
  const [name, setName] = useState('');
  const [icon, setIcon] = useState<string>(WORKSPACE_TYPE_META.couple.icon);
  const [baseCurrency, setBaseCurrency] = useState(settings.baseCurrency || 'USD');
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);

  // Optional starter account (never forced)
  const [createInitialAccount, setCreateInitialAccount] = useState(false);
  const [initialAccountName, setInitialAccountName] = useState('Shared Cash');
  const [initialBalanceInput, setInitialBalanceInput] = useState('');

  // Post-creation optional invite step
  const [createdWorkspace, setCreatedWorkspace] = useState<Workspace | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteSending, setInviteSending] = useState(false);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [inviteNotice, setInviteNotice] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const typeMeta = WORKSPACE_TYPE_META[wsType];

  const handleSelectType = (next: Exclude<WorkspaceType, 'personal'>) => {
    haptics.selection();
    setWsType(next);
    setIcon(WORKSPACE_TYPE_META[next].icon);
  };

  const handleCreate = async () => {
    setErrorMsg(null);
    const resolvedName = name.trim() || typeMeta.suggestedNames[0];

    let initialAccount = null;
    if (createInitialAccount) {
      const cleanAccName = initialAccountName.trim() || 'Shared Account';
      const openingMinor = initialBalanceInput.trim()
        ? (parseAmountToMinor(initialBalanceInput, baseCurrency) ?? 0)
        : 0;
      initialAccount = {
        name: cleanAccName,
        type: 'cash' as const,
        currencyCode: baseCurrency,
        openingBalanceMinor: openingMinor,
      };
    }

    setSubmitting(true);
    try {
      const ws = await createSharedWorkspace({
        name: resolvedName,
        type: wsType,
        icon,
        baseCurrency,
        initialAccount,
      });
      haptics.success();
      setCreatedWorkspace(ws);
    } catch (err) {
      haptics.error();
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create shared Pochette.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateAndShareInvite = async (viaEmail: boolean) => {
    if (!createdWorkspace) return;
    setInviteSending(true);
    setInviteNotice(null);
    try {
      const inv = await createInvitation({
        workspaceId: createdWorkspace.id,
        invitedEmail: viaEmail ? inviteEmail.trim() : null,
        role: 'editor',
      });
      const url = inv.shareUrl ?? '';
      setInviteUrl(url);
      if (viaEmail && inviteEmail.trim()) {
        setInviteNotice(`Invitation created for ${inviteEmail.trim()}. Share the link below if needed.`);
      } else if (url) {
        await Share.share({
          message: `Join "${createdWorkspace.name}" on Pochette: ${url}`,
          url,
        });
      }
      haptics.success();
    } catch (err) {
      haptics.error();
      setInviteNotice(err instanceof Error ? err.message : 'Could not create invitation.');
    } finally {
      setInviteSending(false);
    }
  };

  if (!ent.canCreateSharedPochettes) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
        <ResponsiveHeader title="Shared Pochettes" backFallback="/(tabs)" />
        <ScrollView contentContainerStyle={[styles.content, desktopContentStyle]}>
          <Card elevated style={styles.upgradeCard}>
            <IconBadge
              name="users"
              size={48}
              iconSize={22}
              color={colors.accent}
              backgroundColor={colors.accentSoft}
            />
            <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary }]}>
              Manage money together
            </Text>
            <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, lineHeight: 21 }]}>
              Create a private shared workspace for your partner, family, roommates, or travel group.
              Invited members join free and never need a subscription.
            </Text>
            <View style={[styles.tierBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
              <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                Pochette Plus
              </Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                1 shared Pochette, up to 2 members, shared accounts, budgets, goals & equal splitting.
              </Text>
            </View>
            <View style={[styles.tierBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
              <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                Pochette Pro
              </Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                Unlimited shared Pochettes, up to 10 members, custom/percentage/share splits, granular
                permissions & shared financial intelligence.
              </Text>
            </View>
            <Button
              title="View Plus & Pro Plans"
              onPress={() => router.push('/settings/membership' as never)}
              leftElement={<Lock size={15} color={colors.onAccent} />}
              fullWidth
            />
          </Card>
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (createdWorkspace) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
        <ResponsiveHeader title="Invite Members" backFallback="/(tabs)" />
        <ScrollView contentContainerStyle={[styles.content, desktopContentStyle]}>
          <Card elevated style={styles.createdCard}>
            <View style={styles.createdHero}>
              <IconBadge
                name={createdWorkspace.icon}
                size={52}
                iconSize={24}
                color={colors.accent}
                backgroundColor={colors.accentSoft}
              />
              <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary }]}>
                {createdWorkspace.name} is ready
              </Text>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, textAlign: 'center' }]}>
                Invite someone now or jump straight in and add members later from workspace settings.
              </Text>
            </View>

            <InputField
              label="Invite by Email (Optional)"
              placeholder="partner@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              value={inviteEmail}
              onChangeText={setInviteEmail}
            />

            <View style={styles.inviteActions}>
              {inviteEmail.trim().length > 3 ? (
                <Button
                  title="Send Email Invite"
                  leftElement={<Mail size={15} color={colors.onAccent} />}
                  loading={inviteSending}
                  onPress={() => {
                    void handleCreateAndShareInvite(true);
                  }}
                  fullWidth
                />
              ) : null}
              <Button
                title="Share Invite Link"
                variant={inviteEmail.trim().length > 3 ? 'secondary' : 'primary'}
                leftElement={
                  <Share2
                    size={15}
                    color={inviteEmail.trim().length > 3 ? colors.textPrimary : colors.onAccent}
                  />
                }
                loading={inviteSending}
                onPress={() => {
                  void handleCreateAndShareInvite(false);
                }}
                fullWidth
              />
            </View>

            {inviteNotice ? (
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                {inviteNotice}
              </Text>
            ) : null}

            {inviteUrl ? (
              <View style={[styles.linkPreview, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary }]} selectable>
                  {inviteUrl}
                </Text>
              </View>
            ) : null}

            <Button
              title={inviteUrl ? 'Open Shared Pochette' : 'Skip for Now'}
              variant="secondary"
              onPress={() => router.replace('/(tabs)')}
              fullWidth
            />
          </Card>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ResponsiveHeader title="New Shared Pochette" backFallback="/(tabs)" />

      <ScrollView
        contentContainerStyle={[styles.content, desktopContentStyle]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* 1. Workspace Type */}
        <View style={styles.section}>
          <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
            WORKSPACE TYPE
          </Text>
          <View style={styles.typeGrid}>
            {SHARED_TYPES.map((t) => {
              const meta = WORKSPACE_TYPE_META[t];
              const active = wsType === t;
              return (
                <Pressable
                  key={t}
                  onPress={() => handleSelectType(t)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[
                    styles.typeCard,
                    {
                      backgroundColor: active ? colors.accentSoft : colors.surface,
                      borderColor: active ? colors.accent : colors.border,
                    },
                  ]}
                >
                  <AppIcon
                    name={meta.icon}
                    size={18}
                    color={active ? colors.accent : colors.textSecondary}
                  />
                  <Text
                    style={[
                      TYPOGRAPHY.callout,
                      {
                        color: active ? colors.accent : colors.textPrimary,
                        fontWeight: active ? '600' : '500',
                      },
                    ]}
                  >
                    {meta.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* 2. Name, Suggestions & Currency */}
        <Card style={styles.formCard}>
          <InputField
            label="Workspace Name"
            placeholder={typeMeta.suggestedNames[0]}
            value={name}
            onChangeText={(t) => {
              setName(t);
              setErrorMsg(null);
            }}
          />

          <View style={styles.suggestionsRow}>
            {typeMeta.suggestedNames.map((s) => (
              <Pressable
                key={s}
                onPress={() => {
                  haptics.selection();
                  setName(s);
                }}
                style={[
                  styles.suggestionPill,
                  { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                ]}
              >
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>{s}</Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.fieldGroup}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
              Base Currency
            </Text>
            <Pressable
              onPress={() => {
                haptics.selection();
                setCurrencyPickerOpen(true);
              }}
              style={[
                styles.currencyRow,
                { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
              ]}
            >
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                {baseCurrency}
              </Text>
              <ChevronDown size={16} color={colors.textTertiary} />
            </Pressable>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
              Icon
            </Text>
            <View style={styles.iconGrid}>
              {WORKSPACE_ICONS.map((ic) => {
                const selected = icon === ic;
                return (
                  <Pressable
                    key={ic}
                    onPress={() => {
                      haptics.selection();
                      setIcon(ic);
                    }}
                    style={[
                      styles.iconTile,
                      {
                        backgroundColor: selected ? colors.accentSoft : colors.surfaceSubtle,
                        borderColor: selected ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <AppIcon name={ic} size={18} color={selected ? colors.accent : colors.textSecondary} />
                  </Pressable>
                );
              })}
            </View>
          </View>
        </Card>

        {/* 3. Optional Initial Shared Account */}
        <Card style={styles.formCard}>
          <View style={styles.switchRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                Create a starter shared account
              </Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                Optional. You can add shared accounts anytime later.
              </Text>
            </View>
            <AccentSwitch
              value={createInitialAccount}
              onValueChange={setCreateInitialAccount}
              accessibilityLabel="Create starter shared account"
            />
          </View>

          {createInitialAccount ? (
            <View style={styles.starterFields}>
              <InputField
                label="Account Name"
                placeholder="Shared Cash"
                value={initialAccountName}
                onChangeText={setInitialAccountName}
              />
              <InputField
                label={`Starting Balance (${baseCurrency})`}
                placeholder="0.00"
                keyboardType="decimal-pad"
                value={initialBalanceInput}
                onChangeText={setInitialBalanceInput}
              />
            </View>
          ) : null}
        </Card>

        {errorMsg ? (
          <Text style={[TYPOGRAPHY.caption, { color: colors.expense, textAlign: 'center' }]}>
            {errorMsg}
          </Text>
        ) : null}

        <Button
          title="Create Shared Pochette"
          leftElement={
            submitting ? undefined : <Check size={16} color={colors.onAccent} strokeWidth={2.4} />
          }
          loading={submitting}
          onPress={() => {
            void handleCreate();
          }}
          fullWidth
        />

        <View style={styles.privacyNote}>
          <Users size={13} color={colors.textTertiary} />
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, flex: 1 }]}>
            Shared Pochettes are collaborative workspaces only. Your personal Pochette stays private.
          </Text>
        </View>
      </ScrollView>

      <CurrencyPickerDialog
        visible={currencyPickerOpen}
        value={baseCurrency}
        onSelect={setBaseCurrency}
        onClose={() => setCurrencyPickerOpen(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    padding: SPACING.md,
    paddingBottom: 56,
    gap: SPACING.md,
  },
  section: { gap: SPACING.xs },
  typeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  typeCard: {
    width: '31.5%',
    flexGrow: 1,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    gap: 6,
  },
  formCard: { gap: SPACING.md },
  suggestionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  suggestionPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  fieldGroup: { gap: 6 },
  currencyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 46,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  iconGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  iconTile: {
    width: 42,
    height: 42,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  starterFields: {
    gap: SPACING.sm,
    marginTop: 4,
  },
  privacyNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 4,
  },
  upgradeCard: { gap: SPACING.md },
  tierBox: {
    padding: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 4,
  },
  createdCard: { gap: SPACING.md },
  createdHero: {
    alignItems: 'center',
    gap: SPACING.xs,
  },
  inviteActions: { gap: SPACING.xs },
  linkPreview: {
    padding: SPACING.sm,
    borderRadius: RADII.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
