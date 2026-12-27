import React, { useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Check, Plus, Trash2, UserPlus, Users, X } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { BottomSheet, Button, SegmentedControl } from '@/components/ui';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { useFinanceStore } from '@/store/useFinanceStore';
import type { SplitParticipantInput } from '@/types/store';
import { computeEqualSplitShares, getInitials } from '@/services/ious/engine';
import { formatMoney, minorToMajorNumber, parseAmountToMinor } from '@/utils/money';
import { haptics } from '@/utils/haptics';

export type SplitMode = 'equal' | 'exact' | 'full_for_them';

export interface SplitDraftConfig {
  mode: SplitMode;
  participants: SplitParticipantInput[];
}

const SPLIT_MODE_OPTIONS: readonly { value: SplitMode; label: string }[] = [
  { value: 'equal', label: 'Equal' },
  { value: 'exact', label: 'Exact' },
  { value: 'full_for_them', label: '100% Them' },
];

const SPLIT_MODE_DESCRIPTIONS: Record<SplitMode, string> = {
  equal: 'Split evenly between you and the selected friends.',
  exact: 'Enter the exact amount each friend owes you.',
  full_for_them: 'You paid the entire bill on their behalf ($0 personal spend).',
};

/**
 * Recomputes split participant amounts whenever the parent transaction total changes
 * while keeping `equal` and `full_for_them` modes dynamically in sync.
 */
export function resolveSplitParticipantsForAmount(
  config: SplitDraftConfig,
  totalAmountMinor: number,
): SplitParticipantInput[] {
  const ids = config.participants.map((p) => p.personId);
  if (ids.length === 0) return [];
  if (totalAmountMinor <= 0) {
    return config.participants.map((p) => ({ ...p, amountMinor: 0 }));
  }
  if (config.mode === 'equal') {
    const shares = computeEqualSplitShares(totalAmountMinor, ids.length + 1);
    return ids.map((personId, idx) => ({
      personId,
      amountMinor: shares[idx + 1] ?? 0,
    }));
  }
  if (config.mode === 'full_for_them') {
    const shares = computeEqualSplitShares(totalAmountMinor, ids.length);
    return ids.map((personId, idx) => ({
      personId,
      amountMinor: shares[idx] ?? 0,
    }));
  }
  return config.participants;
}

export interface SplitTransactionSheetProps {
  visible: boolean;
  onClose: () => void;
  totalAmountMinor: number;
  currencyCode: string;
  initialConfig: SplitDraftConfig;
  onApply: (config: SplitDraftConfig) => void;
}

export function SplitTransactionSheet({
  visible,
  onClose,
  totalAmountMinor,
  currencyCode,
  initialConfig,
  onApply,
}: SplitTransactionSheetProps) {
  const { colors } = useTheme();
  const iouPeople = useFinanceStore((s) => s.iouPeople);
  const addIouPerson = useFinanceStore((s) => s.addIouPerson);
  const updateIouPerson = useFinanceStore((s) => s.updateIouPerson);

  const activePeople = useMemo(
    () => iouPeople.filter((p) => !p.deletedAt && !p.isArchived),
    [iouPeople],
  );

  const [mode, setMode] = useState<SplitMode>('equal');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [exactInputs, setExactInputs] = useState<Record<string, string>>({});
  const [newPersonName, setNewPersonName] = useState('');
  const [addingPerson, setAddingPerson] = useState(false);
  const [wasVisible, setWasVisible] = useState(false);

  if (visible && !wasVisible) {
    setWasVisible(true);
    const resolved = resolveSplitParticipantsForAmount(initialConfig, totalAmountMinor);
    setMode(initialConfig.mode);
    setSelectedIds(resolved.map((p) => p.personId));
    const nextExact: Record<string, string> = {};
    for (const p of resolved) {
      if (p.amountMinor > 0) {
        nextExact[p.personId] = String(minorToMajorNumber(p.amountMinor, currencyCode));
      }
    }
    setExactInputs(nextExact);
    setNewPersonName('');
  } else if (!visible && wasVisible) {
    setWasVisible(false);
  }

  const togglePerson = (personId: string) => {
    haptics.selection();
    setSelectedIds((prev) =>
      prev.includes(personId) ? prev.filter((id) => id !== personId) : [...prev, personId],
    );
  };

  const handleQuickAddPerson = async () => {
    const trimmed = newPersonName.trim();
    if (!trimmed || addingPerson) return;
    setAddingPerson(true);
    try {
      const existing = iouPeople.find(
        (p) => !p.deletedAt && p.name.toLowerCase() === trimmed.toLowerCase(),
      );
      let personId: string;
      if (existing) {
        if (existing.isArchived) {
          await updateIouPerson(existing.id, { isArchived: false });
        }
        personId = existing.id;
      } else {
        const created = await addIouPerson(trimmed);
        personId = created.id;
      }
      haptics.success();
      setSelectedIds((prev) => (prev.includes(personId) ? prev : [...prev, personId]));
      setNewPersonName('');
    } finally {
      setAddingPerson(false);
    }
  };

  const computedSplits = useMemo<SplitParticipantInput[]>(() => {
    if (selectedIds.length === 0) return [];
    if (totalAmountMinor <= 0) {
      return selectedIds.map((personId) => ({ personId, amountMinor: 0 }));
    }
    if (mode === 'equal') {
      const shares = computeEqualSplitShares(totalAmountMinor, selectedIds.length + 1);
      return selectedIds.map((personId, idx) => ({
        personId,
        amountMinor: shares[idx + 1] ?? 0,
      }));
    }
    if (mode === 'full_for_them') {
      const shares = computeEqualSplitShares(totalAmountMinor, selectedIds.length);
      return selectedIds.map((personId, idx) => ({
        personId,
        amountMinor: shares[idx] ?? 0,
      }));
    }
    return selectedIds.map((personId) => {
      const parsed = parseAmountToMinor(exactInputs[personId] ?? '0', currencyCode) ?? 0;
      return { personId, amountMinor: Math.max(0, parsed) };
    });
  }, [selectedIds, totalAmountMinor, mode, exactInputs, currencyCode]);

  const friendsTotalMinor = useMemo(
    () => computedSplits.reduce((sum, s) => sum + s.amountMinor, 0),
    [computedSplits],
  );
  const yourShareMinor = Math.max(0, totalAmountMinor - friendsTotalMinor);
  const isOverTotal = totalAmountMinor > 0 && friendsTotalMinor > totalAmountMinor;
  const friendsPct =
    totalAmountMinor > 0
      ? Math.min(100, Math.max(0, (friendsTotalMinor / totalAmountMinor) * 100))
      : 0;
  const yourPct = Math.max(0, 100 - friendsPct);

  const canApply =
    !isOverTotal &&
    (selectedIds.length === 0 ||
      totalAmountMinor === 0 ||
      mode !== 'exact' ||
      friendsTotalMinor > 0);

  const handleApply = () => {
    if (!canApply) return;
    haptics.success();
    onApply({
      mode,
      participants:
        mode === 'exact' && totalAmountMinor > 0
          ? computedSplits.filter((s) => s.amountMinor > 0)
          : computedSplits,
    });
    onClose();
  };

  const handleClearSplit = () => {
    haptics.selection();
    onApply({ mode: 'equal', participants: [] });
    onClose();
  };

  const personMap = useMemo(
    () => new Map(iouPeople.map((p) => [p.id, p])),
    [iouPeople],
  );

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Split Expense"
      subtitle={
        totalAmountMinor > 0
          ? `Total paid: ${formatMoney(totalAmountMinor, currencyCode)}`
          : 'Pick friends now — shares calculate as soon as you enter an amount'
      }
      maxHeightPct={0.88}
      stickyFooter
      footer={
        <View style={styles.footerActions}>
          {initialConfig.participants.length > 0 && (
            <Pressable
              onPress={handleClearSplit}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.clearBtn,
                {
                  borderColor: colors.border,
                  backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                },
              ]}
            >
              <X size={16} color={colors.textSecondary} />
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textSecondary, fontWeight: '600' }]}>
                Clear
              </Text>
            </Pressable>
          )}
          <View style={{ flex: 1 }}>
            <Button
              title={
                selectedIds.length === 0
                  ? 'No Split'
                  : totalAmountMinor > 0
                    ? `Apply Split · ${formatMoney(friendsTotalMinor, currencyCode)} owed`
                    : `Split with ${selectedIds.length} ${selectedIds.length === 1 ? 'person' : 'people'}`
              }
              onPress={handleApply}
              disabled={!canApply}
            />
          </View>
        </View>
      }
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scrollContent}
      >
        {/* Hero Net-Share Allocation Card */}
        <View
          style={[
            styles.heroCard,
            {
              backgroundColor: isOverTotal ? colors.expenseSoft : colors.surfaceSubtle,
              borderColor: isOverTotal ? colors.expense : colors.border,
            },
          ]}
        >
          <View style={styles.heroCols}>
            <View style={styles.heroCol}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                Your share
              </Text>
              <Text
                style={[
                  TYPOGRAPHY.title,
                  TABULAR_NUMS,
                  {
                    color: isOverTotal ? colors.expense : colors.textPrimary,
                    fontWeight: '800',
                  },
                ]}
              >
                {totalAmountMinor > 0
                  ? formatMoney(yourShareMinor, currencyCode)
                  : '—'}
              </Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, fontSize: 11 }]}>
                Counts in budgets
              </Text>
            </View>

            <View style={[styles.heroDivider, { backgroundColor: colors.hairline }]} />

            <View style={[styles.heroCol, { alignItems: 'flex-end' }]}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                Owed to you
              </Text>
              <Text
                style={[
                  TYPOGRAPHY.title,
                  TABULAR_NUMS,
                  {
                    color: isOverTotal ? colors.expense : colors.accent,
                    fontWeight: '800',
                  },
                ]}
              >
                {totalAmountMinor > 0
                  ? formatMoney(friendsTotalMinor, currencyCode)
                  : '—'}
              </Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, fontSize: 11 }]}>
                {selectedIds.length === 0
                  ? 'No one selected'
                  : `${selectedIds.length} ${selectedIds.length === 1 ? 'person' : 'people'}`}
              </Text>
            </View>
          </View>

          {/* Proportional Split Bar */}
          {totalAmountMinor > 0 && (
            <View style={[styles.splitBarTrack, { backgroundColor: colors.border }]}>
              {yourPct > 0 && (
                <View
                  style={[
                    styles.splitBarSegment,
                    { width: `${yourPct}%`, backgroundColor: colors.textPrimary },
                  ]}
                />
              )}
              {friendsPct > 0 && (
                <View
                  style={[
                    styles.splitBarSegment,
                    {
                      width: `${friendsPct}%`,
                      backgroundColor: isOverTotal ? colors.expense : colors.accent,
                    },
                  ]}
                />
              )}
            </View>
          )}

          {isOverTotal && (
            <Text style={[TYPOGRAPHY.caption, { color: colors.expense, fontWeight: '600' }]}>
              Friends&apos; shares exceed {formatMoney(totalAmountMinor, currencyCode)} by{' '}
              {formatMoney(friendsTotalMinor - totalAmountMinor, currencyCode)}.
            </Text>
          )}
        </View>

        {/* Split Mode Selector */}
        <View style={styles.sectionBlock}>
          <SegmentedControl
            options={SPLIT_MODE_OPTIONS}
            value={mode}
            onChange={(v) => {
              haptics.selection();
              setMode(v);
              if (v === 'exact' && totalAmountMinor > 0 && selectedIds.length > 0) {
                const eq = computeEqualSplitShares(totalAmountMinor, selectedIds.length + 1);
                setExactInputs((prev) => {
                  const next = { ...prev };
                  selectedIds.forEach((pid, idx) => {
                    if (!next[pid]) {
                      next[pid] = String(minorToMajorNumber(eq[idx + 1] ?? 0, currencyCode));
                    }
                  });
                  return next;
                });
              }
            }}
          />
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, paddingHorizontal: 2 }]}>
            {SPLIT_MODE_DESCRIPTIONS[mode]}
          </Text>
        </View>

        {/* Quick-Add Friend Input */}
        <View style={styles.sectionBlock}>
          <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
            WHO ARE YOU SPLITTING WITH?
          </Text>
          <View
            style={[
              styles.addPersonRow,
              { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
            ]}
          >
            <UserPlus size={16} color={colors.textTertiary} />
            <TextInput
              value={newPersonName}
              onChangeText={setNewPersonName}
              placeholder="Add a friend (e.g. Alex, Maya)..."
              placeholderTextColor={colors.textTertiary}
              returnKeyType="done"
              onSubmitEditing={() => void handleQuickAddPerson()}
              style={[
                TYPOGRAPHY.body,
                styles.addPersonInput,
                { color: colors.textPrimary },
                Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
              ]}
            />
            <Pressable
              onPress={() => void handleQuickAddPerson()}
              disabled={!newPersonName.trim() || addingPerson}
              accessibilityRole="button"
              accessibilityLabel="Add friend"
              style={[
                styles.addPersonBtn,
                {
                  backgroundColor: newPersonName.trim() ? colors.accent : colors.surfacePressed,
                },
              ]}
            >
              <Plus
                size={16}
                color={newPersonName.trim() ? '#FFFFFF' : colors.textTertiary}
                strokeWidth={2.4}
              />
            </Pressable>
          </View>

          {activePeople.length === 0 ? (
            <View
              style={[
                styles.emptyPeople,
                { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
              ]}
            >
              <Users size={20} color={colors.textTertiary} />
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, textAlign: 'center' }]}>
                Type a friend&apos;s name above and tap + to add them. Stored privately on your device.
              </Text>
            </View>
          ) : (
            <View style={styles.peopleWrap}>
              {activePeople.map((person) => {
                const selected = selectedIds.includes(person.id);
                return (
                  <Pressable
                    key={person.id}
                    onPress={() => togglePerson(person.id)}
                    style={[
                      styles.personChip,
                      {
                        backgroundColor: selected ? colors.accentSoft : colors.surface,
                        borderColor: selected ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <View style={[styles.avatar, { backgroundColor: person.avatarColor }]}>
                      <Text style={styles.avatarText}>{getInitials(person.name)}</Text>
                    </View>
                    <Text
                      style={[
                        TYPOGRAPHY.bodyMedium,
                        {
                          color: selected ? colors.accent : colors.textPrimary,
                          fontWeight: '600',
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {person.name}
                    </Text>
                    {selected && <Check size={14} color={colors.accent} strokeWidth={2.6} />}
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>

        {/* Per-Person Breakdown */}
        {selectedIds.length > 0 && (
          <View style={styles.sectionBlock}>
            <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
              BREAKDOWN
            </Text>
            <View
              style={[
                styles.breakdownCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              {computedSplits.map((split, idx) => {
                const person = personMap.get(split.personId);
                if (!person) return null;
                return (
                  <React.Fragment key={split.personId}>
                    {idx > 0 && (
                      <View style={[styles.rowDivider, { backgroundColor: colors.hairline }]} />
                    )}
                    <View style={styles.breakdownRow}>
                      <View style={[styles.avatarSm, { backgroundColor: person.avatarColor }]}>
                        <Text style={styles.avatarText}>{getInitials(person.name)}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[
                            TYPOGRAPHY.bodyMedium,
                            { color: colors.textPrimary, fontWeight: '600' },
                          ]}
                          numberOfLines={1}
                        >
                          {person.name}
                        </Text>
                        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                          Owes you
                        </Text>
                      </View>

                      {mode === 'exact' ? (
                        <View style={styles.exactInputWrap}>
                          <TextInput
                            value={exactInputs[split.personId] ?? ''}
                            onChangeText={(txt) =>
                              setExactInputs((prev) => ({ ...prev, [split.personId]: txt }))
                            }
                            placeholder="0.00"
                            placeholderTextColor={colors.textTertiary}
                            keyboardType="decimal-pad"
                            style={[
                              TYPOGRAPHY.bodyMedium,
                              TABULAR_NUMS,
                              styles.exactInput,
                              {
                                color: colors.textPrimary,
                                borderColor: colors.border,
                                backgroundColor: colors.surfaceSubtle,
                              },
                              Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
                            ]}
                          />
                          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                            {currencyCode}
                          </Text>
                        </View>
                      ) : (
                        <Text
                          style={[
                            TYPOGRAPHY.bodyMedium,
                            TABULAR_NUMS,
                            { color: colors.accent, fontWeight: '700' },
                          ]}
                        >
                          {totalAmountMinor > 0
                            ? formatMoney(split.amountMinor, currencyCode)
                            : 'Auto'}
                        </Text>
                      )}

                      <Pressable
                        onPress={() => togglePerson(split.personId)}
                        accessibilityLabel={`Remove ${person.name}`}
                        hitSlop={8}
                        style={styles.removeBtn}
                      >
                        <Trash2 size={15} color={colors.textTertiary} />
                      </Pressable>
                    </View>
                  </React.Fragment>
                );
              })}
            </View>
          </View>
        )}
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    gap: SPACING.md,
    paddingBottom: SPACING.md,
  },
  heroCard: {
    borderWidth: 1,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  heroCols: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  heroCol: {
    flex: 1,
    gap: 2,
  },
  heroDivider: {
    width: StyleSheet.hairlineWidth,
    height: 44,
    marginHorizontal: SPACING.md,
  },
  splitBarTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    flexDirection: 'row',
    marginTop: 2,
  },
  splitBarSegment: {
    height: '100%',
  },
  sectionBlock: {
    gap: SPACING.xs,
  },
  addPersonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADII.md,
    paddingLeft: SPACING.md,
    paddingRight: 6,
    height: 46,
    gap: SPACING.sm,
  },
  addPersonInput: {
    flex: 1,
    paddingVertical: 0,
  },
  addPersonBtn: {
    width: 34,
    height: 34,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyPeople: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADII.md,
    padding: SPACING.md,
    alignItems: 'center',
    gap: SPACING.xs,
  },
  peopleWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    marginTop: 4,
  },
  personChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 7,
    paddingHorizontal: 11,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  avatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarSm: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  breakdownCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADII.lg,
    overflow: 'hidden',
  },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: 11,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 54,
  },
  exactInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  exactInput: {
    width: 92,
    textAlign: 'right',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADII.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  removeBtn: {
    padding: 4,
  },
  footerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: SPACING.md,
    height: 48,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
