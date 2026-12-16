import React from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { Coffee, Fuel, Mic, Plus, ShoppingCart, Sparkles, X } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { Button } from '@/components/ui';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import { openScreen } from '@/utils/openScreen';
import { openTransactionEditor } from '@/utils/openTransactionEditor';

interface FirstExpensePromptProps {
  canUsePro: boolean;
  onOpenVoice: () => void;
  onDismiss: () => void;
}

const STARTERS = [
  { label: 'Coffee', merchant: 'Coffee', categoryId: 'cat_restaurants', Icon: Coffee },
  { label: 'Groceries', merchant: 'Groceries', categoryId: 'cat_groceries', Icon: ShoppingCart },
  { label: 'Fuel', merchant: 'Fuel', categoryId: 'cat_fuel', Icon: Fuel },
] as const;

export function FirstExpensePrompt({
  canUsePro,
  onOpenVoice,
  onDismiss,
}: FirstExpensePromptProps) {
  const { colors } = useTheme();
  const isNativeMobile = Platform.OS !== 'web';

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.borderStrong,
        },
      ]}
    >
      <View style={styles.headerRow}>
        <View style={styles.headerCopy}>
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
            Log your first expense
          </Text>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginTop: 2 }]}>
            Pick a quick starter or enter anything — takes 5 seconds.
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss first expense prompt"
          hitSlop={10}
          onPress={() => {
            haptics.selection();
            onDismiss();
          }}
          style={({ pressed }) => [
            styles.closeBtn,
            { backgroundColor: colors.surfaceSubtle, opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <X size={15} color={colors.textTertiary} strokeWidth={2} />
        </Pressable>
      </View>

      <View style={styles.chipsRow}>
        {STARTERS.map(({ label, merchant, categoryId, Icon }) => (
          <Pressable
            key={label}
            accessibilityRole="button"
            accessibilityLabel={`Log ${label}`}
            onPress={() => {
              haptics.selection();
              openTransactionEditor({
                pathname: '/transaction/new',
                params: { type: 'expense', merchant, categoryId },
              });
            }}
            style={({ pressed }) => [
              styles.chip,
              {
                backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                borderColor: colors.border,
              },
            ]}
          >
            <Icon size={14} color={colors.textPrimary} strokeWidth={2} />
            <Text style={[TYPOGRAPHY.captionMedium, { color: colors.textPrimary }]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      <Button
        title="Log an expense"
        onPress={() => {
          haptics.medium();
          openTransactionEditor('/transaction/new');
        }}
        leftElement={<Plus size={17} color={colors.onAccent} strokeWidth={2.3} />}
        fullWidth
      />

      {isNativeMobile && (
        <View style={styles.altRow}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              haptics.selection();
              if (canUsePro) onOpenVoice();
              else openScreen('/settings/membership?plan=pro');
            }}
            style={({ pressed }) => [
              styles.altBtn,
              {
                backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                borderColor: colors.border,
              },
            ]}
          >
            <Mic size={14} color={colors.textSecondary} strokeWidth={2} />
            <Text style={[TYPOGRAPHY.captionMedium, { color: colors.textSecondary }]}>
              Try Voice
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              haptics.selection();
              openScreen(canUsePro ? '/settings/smart-capture' : '/settings/membership?plan=pro');
            }}
            style={({ pressed }) => [
              styles.altBtn,
              {
                backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                borderColor: colors.border,
              },
            ]}
          >
            <Sparkles size={14} color={colors.textSecondary} strokeWidth={2} />
            <Text style={[TYPOGRAPHY.captionMedium, { color: colors.textSecondary }]}>
              Smart Capture
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.md,
    gap: 12,
    marginTop: SPACING.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerCopy: {
    flex: 1,
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  altRow: {
    flexDirection: 'row',
    gap: 8,
  },
  altBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
});
