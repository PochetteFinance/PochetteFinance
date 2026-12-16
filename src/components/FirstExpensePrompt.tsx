import React from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { Coffee, Fuel, Mic, Plus, ShoppingCart, Sparkles } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { BottomSheet, Button } from '@/components/ui';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import { openScreen } from '@/utils/openScreen';
import { openTransactionEditor } from '@/utils/openTransactionEditor';

interface FirstExpensePromptProps {
  visible: boolean;
  canUsePro: boolean;
  onOpenVoice: () => void;
  onClose: () => void;
}

const STARTERS = [
  { label: 'Coffee', merchant: 'Coffee', categoryId: 'cat_restaurants', Icon: Coffee },
  { label: 'Groceries', merchant: 'Groceries', categoryId: 'cat_groceries', Icon: ShoppingCart },
  { label: 'Fuel', merchant: 'Fuel', categoryId: 'cat_fuel', Icon: Fuel },
] as const;

export function FirstExpensePrompt({
  visible,
  canUsePro,
  onOpenVoice,
  onClose,
}: FirstExpensePromptProps) {
  const { colors } = useTheme();
  const isNativeMobile = Platform.OS !== 'web';

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Log your first expense"
      scrollable={false}
    >
      <View style={styles.body}>
        <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
          Pick a quick starter or enter anything — takes 5 seconds.
        </Text>

        <View style={styles.chipsRow}>
          {STARTERS.map(({ label, merchant, categoryId, Icon }) => (
            <Pressable
              key={label}
              accessibilityRole="button"
              accessibilityLabel={`Log ${label}`}
              onPress={() => {
                haptics.selection();
                onClose();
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
              <Icon size={15} color={colors.textPrimary} strokeWidth={2} />
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>{label}</Text>
            </Pressable>
          ))}
        </View>

        <Button
          title="Log an expense"
          onPress={() => {
            haptics.medium();
            onClose();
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
                onClose();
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
                onClose();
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

        <Pressable
          accessibilityRole="button"
          onPress={() => {
            haptics.selection();
            onClose();
          }}
          style={({ pressed }) => [styles.laterBtn, pressed && { opacity: 0.6 }]}
        >
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>Maybe later</Text>
        </Pressable>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: SPACING.md,
    paddingBottom: SPACING.xs,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    flex: 1,
    minWidth: 96,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: RADII.md,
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
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  laterBtn: {
    alignSelf: 'center',
    paddingVertical: 4,
    paddingHorizontal: 12,
  },
});
