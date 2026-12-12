import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/Typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Check,
  Pencil,
  Plus,
} from 'lucide-react-native';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { useFinanceStore } from '@/store/useFinanceStore';
import type { Category, CategoryKind } from '@/types/domain';
import {
  Badge,
  BottomSheet,
  Button,
  Card,
  Divider,
  EmptyState,
  IconBadge,
  InputField,
  SegmentedControl,
} from '@/components/ui';
import { AppIcon, SELECTABLE_ICON_NAMES } from '@/utils/icons';
import { haptics } from '@/utils/haptics';

const CATEGORY_COLORS = [
  '#1F8A65',
  '#34A87E',
  '#4E7AA8',
  '#6E74C9',
  '#9D6EB8',
  '#D97757',
  '#C98A3A',
  '#B86E8E',
  '#C95A5A',
  '#6E7A8A',
  '#7A6F64',
  '#52525B',
] as const;

export default function CategoriesSettingsScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const categories = useFinanceStore((s) => s.categories);
  const addCategory = useFinanceStore((s) => s.addCategory);
  const updateCategory = useFinanceStore((s) => s.updateCategory);
  const archiveCategory = useFinanceStore((s) => s.archiveCategory);

  const [kind, setKind] = useState<CategoryKind>('expense');
  const [showArchived, setShowArchived] = useState(false);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('tag');
  const [color, setColor] = useState<string>(CATEGORY_COLORS[0]);
  const [parentId, setParentId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(
    () =>
      categories
        .filter((c) => !c.deletedAt && c.kind === kind && (showArchived ? c.isArchived : !c.isArchived))
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
    [categories, kind, showArchived],
  );

  const topLevel = useMemo(
    () => filtered.filter((c) => !c.parentId),
    [filtered],
  );

  const childrenByParent = useMemo(() => {
    const map = new Map<string, Category[]>();
    for (const c of filtered) {
      if (c.parentId) {
        const list = map.get(c.parentId) ?? [];
        list.push(c);
        map.set(c.parentId, list);
      }
    }
    return map;
  }, [filtered]);

  const orphanSubs = useMemo(() => {
    const parentIds = new Set(topLevel.map((p) => p.id));
    return filtered.filter((c) => c.parentId && !parentIds.has(c.parentId));
  }, [filtered, topLevel]);

  const availableParents = useMemo(
    () =>
      categories.filter(
        (c) =>
          !c.deletedAt &&
          !c.isArchived &&
          c.kind === kind &&
          !c.parentId &&
          c.id !== editing?.id,
      ),
    [categories, editing?.id, kind],
  );

  const openCreate = () => {
    setEditing(null);
    setName('');
    setIcon('tag');
    setColor(CATEGORY_COLORS[0]);
    setParentId(null);
    setFormError(null);
    setSheetOpen(true);
  };

  const openEdit = (cat: Category) => {
    setEditing(cat);
    setName(cat.name);
    setIcon(cat.icon);
    setColor(cat.color);
    setParentId(cat.parentId);
    setFormError(null);
    setSheetOpen(true);
  };

  const handleSave = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setFormError('Please enter a category name.');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await updateCategory(editing.id, {
          name: trimmed,
          icon,
          color,
          parentId,
        });
      } else {
        await addCategory({
          name: trimmed,
          kind,
          icon,
          color,
          parentId,
        });
      }
      haptics.success();
      setSheetOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleArchive = async (cat: Category) => {
    haptics.medium();
    await archiveCategory(cat.id, !cat.isArchived);
  };

  const renderCategoryRow = (cat: Category, isSub = false) => (
    <View key={cat.id} style={[styles.catRow, isSub && styles.subRow]}>
      <IconBadge
        name={cat.icon}
        size={isSub ? 32 : 38}
        color={cat.color}
        backgroundColor={`${cat.color}1E`}
      />
      <View style={styles.catCopy}>
        <View style={styles.catTitleLine}>
          <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]} numberOfLines={1}>
            {cat.name}
          </Text>
          {cat.isSystem ? <Badge label="Built-in" tone="neutral" /> : null}
          {isSub ? <Badge label="Sub" tone="accent" /> : null}
        </View>
      </View>
      <View style={styles.rowActions}>
        <Pressable
          onPress={() => {
            haptics.selection();
            openEdit(cat);
          }}
          accessibilityRole="button"
          accessibilityLabel={`Edit ${cat.name}`}
          style={[styles.iconActionBtn, { backgroundColor: colors.surfaceSubtle }]}
        >
          <Pencil size={15} color={colors.textSecondary} strokeWidth={1.9} />
        </Pressable>
        <Pressable
          onPress={() => handleToggleArchive(cat)}
          accessibilityRole="button"
          accessibilityLabel={cat.isArchived ? `Restore ${cat.name}` : `Archive ${cat.name}`}
          style={[styles.iconActionBtn, { backgroundColor: colors.surfaceSubtle }]}
        >
          {cat.isArchived ? (
            <ArchiveRestore size={15} color={colors.accent} strokeWidth={1.9} />
          ) : (
            <Archive size={15} color={colors.textSecondary} strokeWidth={1.9} />
          )}
        </Pressable>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={[styles.navBar, { borderBottomColor: colors.hairline }]}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.textPrimary} strokeWidth={1.9} />
        </Pressable>
        <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Categories</Text>
        <Pressable onPress={openCreate} accessibilityRole="button" accessibilityLabel="Add category" style={styles.backBtn}>
          <Plus size={22} color={colors.accent} strokeWidth={2.2} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <SegmentedControl
          options={[
            { value: 'expense', label: 'Expense' },
            { value: 'income', label: 'Income' },
          ]}
          value={kind}
          onChange={setKind}
        />

        <View style={styles.filterLine}>
          <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
            Archiving hides a category from new entries while preserving historical reports.
          </Text>
          <Pressable
            onPress={() => {
              haptics.selection();
              setShowArchived((prev) => !prev);
            }}
            style={[
              styles.archivePill,
              {
                backgroundColor: showArchived ? colors.accentSoft : colors.surface,
                borderColor: showArchived ? colors.accent : colors.border,
              },
            ]}
          >
            <Text style={[TYPOGRAPHY.caption, { color: showArchived ? colors.accent : colors.textSecondary }]}>
              {showArchived ? 'Viewing Archived' : 'Show Archived'}
            </Text>
          </Pressable>
        </View>

        {topLevel.length === 0 && orphanSubs.length === 0 ? (
          <Card>
            <EmptyState
              icon="tag"
              title={showArchived ? 'No Archived Categories' : 'No Categories Yet'}
              description={
                showArchived
                  ? 'Archived categories will appear here and can be restored anytime.'
                  : 'Add custom categories to organize your spending and income.'
              }
              actionLabel={showArchived ? undefined : 'Add Category'}
              onAction={showArchived ? undefined : openCreate}
            />
          </Card>
        ) : (
          <Card padding="none">
            {topLevel.map((cat, idx) => {
              const subs = childrenByParent.get(cat.id) ?? [];
              const isLast = idx === topLevel.length - 1 && orphanSubs.length === 0;
              return (
                <React.Fragment key={cat.id}>
                  {renderCategoryRow(cat, false)}
                  {subs.map((sub) => (
                    <React.Fragment key={sub.id}>
                      <Divider inset={64} />
                      {renderCategoryRow(sub, true)}
                    </React.Fragment>
                  ))}
                  {!isLast && <Divider inset={64} />}
                </React.Fragment>
              );
            })}
            {orphanSubs.map((sub, idx) => (
              <React.Fragment key={sub.id}>
                {renderCategoryRow(sub, true)}
                {idx < orphanSubs.length - 1 && <Divider inset={64} />}
              </React.Fragment>
            ))}
          </Card>
        )}
      </ScrollView>

      <BottomSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={editing ? 'Edit Category' : `New ${kind === 'expense' ? 'Expense' : 'Income'} Category`}
        footer={
          <Button
            title={editing ? 'Save Changes' : 'Create Category'}
            onPress={handleSave}
            loading={saving}
            fullWidth
          />
        }
      >
        <View style={styles.sheetBody}>
          <InputField
            label="Category Name"
            value={name}
            onChangeText={(t) => {
              setName(t);
              setFormError(null);
            }}
            placeholder="e.g. Coffee, Side Hustle"
            error={formError}
          />

          {/* Parent Category (Optional Subcategory) */}
          <View>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginBottom: 6 }]}>
              Parent Category (Optional)
            </Text>
            <View style={styles.parentRow}>
              <Pressable
                onPress={() => setParentId(null)}
                style={[
                  styles.parentChip,
                  {
                    backgroundColor: parentId === null ? colors.accentSoft : colors.surfaceSubtle,
                    borderColor: parentId === null ? colors.accent : colors.border,
                  },
                ]}
              >
                <Text style={[TYPOGRAPHY.caption, { color: parentId === null ? colors.accent : colors.textPrimary }]}>
                  Top-Level
                </Text>
              </Pressable>
              {availableParents.map((p) => {
                const selected = parentId === p.id;
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => setParentId(p.id)}
                    style={[
                      styles.parentChip,
                      {
                        backgroundColor: selected ? colors.accentSoft : colors.surfaceSubtle,
                        borderColor: selected ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <Text style={[TYPOGRAPHY.caption, { color: selected ? colors.accent : colors.textPrimary }]}>
                      {p.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Color Swatches */}
          <View>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginBottom: 8 }]}>
              Accent Color
            </Text>
            <View style={styles.swatchGrid}>
              {CATEGORY_COLORS.map((hex) => {
                const selected = color === hex;
                return (
                  <Pressable
                    key={hex}
                    onPress={() => {
                      haptics.selection();
                      setColor(hex);
                    }}
                    style={[
                      styles.swatch,
                      { backgroundColor: hex, borderColor: selected ? colors.textPrimary : 'transparent' },
                    ]}
                  >
                    {selected ? <Check size={14} color="#FFFFFF" strokeWidth={2.5} /> : null}
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Icon Picker */}
          <View>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginBottom: 8 }]}>
              Icon
            </Text>
            <View style={styles.iconGrid}>
              {SELECTABLE_ICON_NAMES.map((iconName) => {
                const selected = icon === iconName;
                return (
                  <Pressable
                    key={iconName}
                    onPress={() => {
                      haptics.selection();
                      setIcon(iconName);
                    }}
                    style={[
                      styles.iconOption,
                      {
                        backgroundColor: selected ? `${color}22` : colors.surfaceSubtle,
                        borderColor: selected ? color : colors.border,
                      },
                    ]}
                  >
                    <AppIcon name={iconName} size={18} color={selected ? color : colors.textSecondary} />
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.sm,
    height: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { padding: SPACING.md, paddingBottom: 56, gap: SPACING.md },
  filterLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  archivePill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  catRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    gap: SPACING.sm,
    minHeight: 58,
  },
  subRow: {
    paddingLeft: 38,
  },
  catCopy: { flex: 1 },
  catTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowActions: { flexDirection: 'row', gap: 6 },
  iconActionBtn: {
    width: 34,
    height: 34,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetBody: { gap: SPACING.md, paddingBottom: SPACING.sm },
  parentRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 2 },
  parentChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  swatchGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  swatch: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  iconOption: {
    width: 44,
    height: 44,
    borderRadius: RADII.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
