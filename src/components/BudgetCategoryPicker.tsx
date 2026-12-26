import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Check, Layers } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { IconBadge } from '@/components/ui';
import { useVisibleCategories } from '@/components/CategoryPicker';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';

export interface BudgetCategoryPickerProps {
  selectedIds: readonly string[];
  onChange: (nextIds: string[]) => void;
  label?: string;
}

export function BudgetCategoryPicker({
  selectedIds,
  onChange,
  label = 'Categories',
}: BudgetCategoryPickerProps) {
  const { colors } = useTheme();
  const categories = useVisibleCategories('expense', { includeSubcategories: false });
  const isOverall = selectedIds.length === 0;

  const toggleCategory = (id: string) => {
    haptics.selection();
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((item) => item !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  return (
    <View style={styles.root}>
      <View style={styles.labelRow}>
        <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
          {label}
        </Text>
        <Text style={[TYPOGRAPHY.caption, { color: isOverall ? colors.textTertiary : colors.accent }]}>
          {isOverall
            ? 'All spending'
            : `${selectedIds.length} selected`}
        </Text>
      </View>

      <View style={styles.grid}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: isOverall }}
          onPress={() => {
            haptics.selection();
            onChange([]);
          }}
          style={({ pressed }) => [
            styles.chip,
            {
              backgroundColor: isOverall
                ? colors.accentSoft
                : pressed
                  ? colors.surfacePressed
                  : colors.surfaceSubtle,
              borderColor: isOverall ? colors.accent : colors.border,
            },
          ]}
        >
          <Layers size={14} color={isOverall ? colors.accent : colors.textSecondary} strokeWidth={2} />
          <Text
            style={[
              TYPOGRAPHY.caption,
              {
                color: isOverall ? colors.accent : colors.textPrimary,
                fontWeight: isOverall ? '700' : '500',
              },
            ]}
          >
            All spending
          </Text>
          {isOverall ? <Check size={13} color={colors.accent} strokeWidth={2.6} /> : null}
        </Pressable>

        {categories.map((cat) => {
          const selected = selectedIds.includes(cat.id);
          return (
            <Pressable
              key={cat.id}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: selected }}
              onPress={() => toggleCategory(cat.id)}
              style={({ pressed }) => [
                styles.chip,
                {
                  backgroundColor: selected
                    ? colors.accentSoft
                    : pressed
                      ? colors.surfacePressed
                      : colors.surfaceSubtle,
                  borderColor: selected ? colors.accent : colors.border,
                },
              ]}
            >
              <IconBadge
                name={cat.icon}
                size={20}
                iconSize={11}
                color={cat.color}
                backgroundColor={`${cat.color}1F`}
              />
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  {
                    color: selected ? colors.accent : colors.textPrimary,
                    fontWeight: selected ? '700' : '500',
                  },
                ]}
                numberOfLines={1}
              >
                {cat.name}
              </Text>
              {selected ? <Check size={13} color={colors.accent} strokeWidth={2.6} /> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: 8,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: 1,
    maxWidth: '100%',
  },
});
