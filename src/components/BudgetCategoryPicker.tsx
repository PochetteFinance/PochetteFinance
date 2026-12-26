import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Check, ChevronRight, Layers, Search } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { BottomSheet, Button, Divider, IconBadge, InputField } from '@/components/ui';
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
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const isOverall = selectedIds.length === 0;
  const selectedCategories = useMemo(
    () => categories.filter((cat) => selectedIds.includes(cat.id)),
    [categories, selectedIds],
  );

  const filteredCategories = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter((cat) => cat.name.toLowerCase().includes(q));
  }, [categories, query]);

  const summaryText = useMemo(() => {
    if (selectedCategories.length === 0) return 'All spending';
    if (selectedCategories.length === 1) return selectedCategories[0].name;
    if (selectedCategories.length === 2) {
      return `${selectedCategories[0].name}, ${selectedCategories[1].name}`;
    }
    return `${selectedCategories[0].name}, ${selectedCategories[1].name} +${selectedCategories.length - 2}`;
  }, [selectedCategories]);

  const toggleCategory = (id: string) => {
    haptics.selection();
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((item) => item !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  const closeSheet = () => {
    setOpen(false);
    setQuery('');
  };

  return (
    <View style={styles.root}>
      <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
        {label}
      </Text>

      <Pressable
        onPress={() => {
          haptics.selection();
          setOpen(true);
        }}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${summaryText}`}
        style={({ pressed }) => [
          styles.trigger,
          {
            backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
            borderColor: colors.border,
          },
        ]}
      >
        {isOverall ? (
          <View style={[styles.overallIcon, { backgroundColor: colors.accentSoft }]}>
            <Layers size={16} color={colors.accent} strokeWidth={2} />
          </View>
        ) : (
          <View style={styles.stackedIcons}>
            {selectedCategories.slice(0, 3).map((cat, idx) => (
              <View
                key={cat.id}
                style={[
                  styles.miniIconWrap,
                  { marginLeft: idx === 0 ? 0 : -8, borderColor: colors.surfaceSubtle },
                ]}
              >
                <IconBadge
                  name={cat.icon}
                  size={26}
                  iconSize={13}
                  color={cat.color}
                  backgroundColor={`${cat.color}24`}
                />
              </View>
            ))}
          </View>
        )}

        <View style={styles.triggerCopy}>
          <Text
            style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, fontWeight: '600' }]}
            numberOfLines={1}
          >
            {summaryText}
          </Text>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]} numberOfLines={1}>
            {isOverall
              ? 'Tracks every expense category'
              : `${selectedCategories.length} ${selectedCategories.length === 1 ? 'category' : 'categories'} selected`}
          </Text>
        </View>

        <ChevronRight size={17} color={colors.textTertiary} />
      </Pressable>

      <BottomSheet
        visible={open}
        onClose={closeSheet}
        title="Budget categories"
        subtitle="Choose All spending or select one or more categories"
        stickyFooter
        footer={
          <Button
            title={isOverall ? 'Done (All spending)' : `Done (${selectedIds.length} selected)`}
            onPress={closeSheet}
            fullWidth
          />
        }
      >
        <View style={styles.sheetContent}>
          <InputField
            placeholder="Search categories"
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
            leftElement={<Search size={16} color={colors.textTertiary} />}
          />

          <View style={[styles.listCard, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isOverall }}
              onPress={() => {
                haptics.selection();
                onChange([]);
              }}
              style={({ pressed }) => [
                styles.row,
                pressed && { backgroundColor: colors.surfacePressed },
              ]}
            >
              <View style={[styles.overallIcon, { backgroundColor: colors.accentSoft }]}>
                <Layers size={16} color={colors.accent} strokeWidth={2} />
              </View>
              <View style={styles.triggerCopy}>
                <Text
                  style={[
                    TYPOGRAPHY.bodyMedium,
                    { color: isOverall ? colors.accent : colors.textPrimary, fontWeight: '600' },
                  ]}
                >
                  All spending
                </Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                  Overall budget across every category
                </Text>
              </View>
              <View
                style={[
                  styles.checkbox,
                  {
                    backgroundColor: isOverall ? colors.accent : 'transparent',
                    borderColor: isOverall ? colors.accent : colors.borderStrong,
                  },
                ]}
              >
                {isOverall ? <Check size={13} color={colors.onAccent} strokeWidth={2.6} /> : null}
              </View>
            </Pressable>
          </View>

          <View style={[styles.listCard, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
            {filteredCategories.length === 0 ? (
              <View style={styles.emptyRow}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                  No categories match your search.
                </Text>
              </View>
            ) : (
              filteredCategories.map((cat, idx) => {
                const selected = selectedIds.includes(cat.id);
                return (
                  <React.Fragment key={cat.id}>
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: selected }}
                      onPress={() => toggleCategory(cat.id)}
                      style={({ pressed }) => [
                        styles.row,
                        pressed && { backgroundColor: colors.surfacePressed },
                      ]}
                    >
                      <IconBadge
                        name={cat.icon}
                        size={34}
                        iconSize={16}
                        color={cat.color}
                        backgroundColor={`${cat.color}1F`}
                      />
                      <Text
                        style={[
                          TYPOGRAPHY.bodyMedium,
                          {
                            color: selected ? colors.accent : colors.textPrimary,
                            fontWeight: selected ? '600' : '500',
                            flex: 1,
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {cat.name}
                      </Text>
                      <View
                        style={[
                          styles.checkbox,
                          {
                            backgroundColor: selected ? colors.accent : 'transparent',
                            borderColor: selected ? colors.accent : colors.borderStrong,
                          },
                        ]}
                      >
                        {selected ? <Check size={13} color={colors.onAccent} strokeWidth={2.6} /> : null}
                      </View>
                    </Pressable>
                    {idx < filteredCategories.length - 1 ? <Divider inset={60} /> : null}
                  </React.Fragment>
                );
              })
            )}
          </View>
        </View>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: 6,
  },
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  overallIcon: {
    width: 34,
    height: 34,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  stackedIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
  },
  miniIconWrap: {
    borderRadius: 10,
    borderWidth: 2,
    overflow: 'hidden',
  },
  triggerCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  sheetContent: {
    gap: SPACING.md,
    paddingBottom: SPACING.md,
  },
  listCard: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyRow: {
    padding: SPACING.md,
    alignItems: 'center',
  },
});
