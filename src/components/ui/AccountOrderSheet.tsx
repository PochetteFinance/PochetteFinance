import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ArrowDown, ArrowUp } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import type { Account } from '@/types/domain';
import { haptics } from '@/utils/haptics';
import { AppIcon } from '@/utils/icons';
import { BottomSheet } from './BottomSheet';
import { Button } from './Primitives';

interface AccountOrderSheetProps {
  accounts: readonly Account[];
  visible: boolean;
  onClose: () => void;
  onSave: (ids: readonly string[]) => Promise<void>;
}

export function AccountOrderSheet({ accounts, visible, onClose, onSave }: AccountOrderSheetProps) {
  const { colors } = useTheme();
  const [wasOpen, setWasOpen] = useState(false);
  const [ids, setIds] = useState<string[]>([]);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  if (wasOpen !== visible) {
    setWasOpen(visible);
    if (visible) {
      setIds(accounts.map((account) => account.id));
      setError(undefined);
    }
  }

  const changed = ids.length !== accounts.length || ids.some((id, index) => id !== accounts[index]?.id);
  const byId = new Map(accounts.map((account) => [account.id, account]));

  function move(id: string, offset: -1 | 1) {
    haptics.selection();
    setIds((current) => {
      const index = current.indexOf(id);
      const target = index + offset;
      if (index < 0 || target < 0 || target >= current.length) return current;
      const next = [...current];
      next[index] = current[target];
      next[target] = id;
      return next;
    });
  }

  async function save() {
    if (savingRef.current || !changed) return;
    savingRef.current = true;
    setSaving(true);
    setError(undefined);
    try {
      await onSave(ids);
      haptics.success();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the account order. Try again.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <BottomSheet
      visible={visible}
      dismissible={!saving}
      onClose={() => { if (!savingRef.current) onClose(); }}
      title="Reorder accounts"
      subtitle="Set the order on Home and within each Accounts section."
      footer={<Button title="Save order" loading={saving} disabled={!changed} onPress={save} />}
      contentStyle={styles.body}
    >
      <View style={[styles.list, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {ids.map((id, index) => {
          const account = byId.get(id);
          if (!account) return null;
          return (
            <View
              key={id}
              style={[styles.row, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline }]}
            >
              <View style={[styles.icon, { backgroundColor: colors.surfaceSubtle }]}>
                <AppIcon name={account.icon} size={17} color={colors.textSecondary} />
              </View>
              <Text style={[TYPOGRAPHY.bodyMedium, styles.name, { color: colors.textPrimary }]} numberOfLines={1}>
                {account.name}
              </Text>
              <View style={styles.actions}>
                {([-1, 1] as const).map((offset) => {
                  const disabled = saving || index + offset < 0 || index + offset >= ids.length;
                  const Icon = offset === -1 ? ArrowUp : ArrowDown;
                  return (
                    <Pressable
                      key={offset}
                      accessibilityRole="button"
                      accessibilityLabel={`Move ${account.name} ${offset === -1 ? 'up' : 'down'}`}
                      accessibilityState={{ disabled }}
                      disabled={disabled}
                      onPress={() => move(id, offset)}
                      style={({ pressed }) => [
                        styles.moveButton,
                        { backgroundColor: pressed ? colors.surfaceSubtle : 'transparent', opacity: disabled ? 0.32 : 1 },
                      ]}
                    >
                      <Icon size={18} color={colors.textPrimary} />
                    </Pressable>
                  );
                })}
              </View>
            </View>
          );
        })}
      </View>
      {error ? <Text accessibilityRole="alert" style={[TYPOGRAPHY.caption, { color: colors.expense }]}>{error}</Text> : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingTop: SPACING.xs,
    gap: SPACING.sm,
  },
  list: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADII.md,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: SPACING.sm,
    paddingRight: SPACING.xs,
    paddingVertical: SPACING.xs,
    gap: SPACING.sm,
  },
  icon: {
    width: 34,
    height: 34,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    flex: 1,
    minWidth: 0,
  },
  actions: {
    flexDirection: 'row',
  },
  moveButton: {
    width: 44,
    height: 44,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
