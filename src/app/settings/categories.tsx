import { SelectionLabel } from '@/components/ui/SelectionLabel';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Text } from '@/components/Typography';
import { CategorySelectField } from '@/components/CategoryPicker';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Archive,
  ArchiveRestore,
  Check,
  Pencil,
  Trash2,
} from 'lucide-react-native';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { HeaderAddButton, ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
import { useFinanceStore } from '@/store/useFinanceStore';
import type { Category, CategoryKind } from '@/types/domain';
import {
  AccentSwitch,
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
import { showConfirm } from '@/utils/alert';

const PAGER_SPRING = { damping: 28, stiffness: 280, mass: 0.85, overshootClamping: true };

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
  const { create } = useLocalSearchParams<{ create?: CategoryKind }>();
  const { colors, reducedMotion } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const desktopContentStyle = useDesktopContentStyle(860);
  const categories = useFinanceStore((s) => s.categories);
  const transactions = useFinanceStore((s) => s.transactions);
  const budgets = useFinanceStore((s) => s.budgets);
  const recurringRules = useFinanceStore((s) => s.recurringRules);
  const addCategory = useFinanceStore((s) => s.addCategory);
  const updateCategory = useFinanceStore((s) => s.updateCategory);
  const archiveCategory = useFinanceStore((s) => s.archiveCategory);
  const deleteCategory = useFinanceStore((s) => s.deleteCategory);

  const [kind, setKind] = useState<CategoryKind>(create === 'income' ? 'income' : 'expense');
  const [showArchived, setShowArchived] = useState(false);

  const [pagerWidth, setPagerWidth] = useState(windowWidth);
  const pagerWidthSV = useSharedValue(windowWidth);
  const pagerProgress = useSharedValue(kind === 'income' ? 1 : 0);
  const dragStartProgress = useSharedValue(kind === 'income' ? 1 : 0);

  useEffect(() => {
    pagerWidthSV.set(pagerWidth);
  }, [pagerWidth, pagerWidthSV]);

  useEffect(() => {
    const target = kind === 'income' ? 1 : 0;
    if (reducedMotion) {
      pagerProgress.set(target);
    } else {
      pagerProgress.set(withSpring(target, PAGER_SPRING));
    }
  }, [kind, pagerProgress, reducedMotion]);

  const commitKind = useCallback((next: CategoryKind) => {
    setKind((prev) => {
      if (prev !== next) haptics.selection();
      return next;
    });
  }, []);

  const swipeGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(Platform.OS !== 'web')
        .activeOffsetX([-10, 10])
        .failOffsetY([-18, 18])
        .onStart(() => {
          'worklet';
          cancelAnimation(pagerProgress);
          dragStartProgress.set(pagerProgress.value);
        })
        .onUpdate((e) => {
          'worklet';
          const w = pagerWidthSV.value;
          if (w <= 0 || reducedMotion) return;
          const raw = dragStartProgress.value - e.translationX / w;
          pagerProgress.set(Math.max(0, Math.min(1, raw)));
        })
        .onEnd((e) => {
          'worklet';
          const w = pagerWidthSV.value;
          const baseIdx = Math.round(dragStartProgress.value);
          const left = w > 0 && (e.translationX < -w * 0.2 || (e.translationX < -20 && e.velocityX < -320));
          const right = w > 0 && (e.translationX > w * 0.2 || (e.translationX > 20 && e.velocityX > 320));
          const targetIdx = Math.max(0, Math.min(1, baseIdx + (left ? 1 : right ? -1 : 0)));
          if (reducedMotion) {
            pagerProgress.set(targetIdx);
          } else {
            const rawVel = w > 0 ? -e.velocityX / w : 0;
            const velocity = Math.max(-4, Math.min(4, rawVel));
            pagerProgress.set(withSpring(targetIdx, { ...PAGER_SPRING, velocity }));
          }
          scheduleOnRN(commitKind, targetIdx === 1 ? 'income' : 'expense');
        })
        .onFinalize((_, success) => {
          'worklet';
          if (success) return;
          const snapIdx = Math.max(0, Math.min(1, Math.round(pagerProgress.value)));
          pagerProgress.set(reducedMotion ? snapIdx : withSpring(snapIdx, PAGER_SPRING));
          scheduleOnRN(commitKind, snapIdx === 1 ? 'income' : 'expense');
        }),
    [commitKind, dragStartProgress, pagerProgress, pagerWidthSV, reducedMotion],
  );

  const pagerTrackStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -pagerProgress.value * pagerWidthSV.value }],
  }));

  const expensePaneStyle = useAnimatedStyle(() => {
    if (reducedMotion) return { opacity: 1, transform: [{ scale: 1 }, { translateY: 0 }] };
    const d = Math.abs(pagerProgress.value - 0);
    return {
      opacity: interpolate(d, [0, 0.65, 1], [1, 0.68, 0.42], Extrapolation.CLAMP),
      transform: [
        { scale: interpolate(d, [0, 1], [1, 0.96], Extrapolation.CLAMP) },
        { translateY: interpolate(d, [0, 1], [0, 8], Extrapolation.CLAMP) },
      ],
    };
  }, [reducedMotion]);

  const incomePaneStyle = useAnimatedStyle(() => {
    if (reducedMotion) return { opacity: 1, transform: [{ scale: 1 }, { translateY: 0 }] };
    const d = Math.abs(pagerProgress.value - 1);
    return {
      opacity: interpolate(d, [0, 0.65, 1], [1, 0.68, 0.42], Extrapolation.CLAMP),
      transform: [
        { scale: interpolate(d, [0, 1], [1, 0.96], Extrapolation.CLAMP) },
        { translateY: interpolate(d, [0, 1], [0, 8], Extrapolation.CLAMP) },
      ],
    };
  }, [reducedMotion]);

  const [sheetOpen, setSheetOpen] = useState(create === 'income' || create === 'expense');
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('tag');
  const [color, setColor] = useState<string>(CATEGORY_COLORS[0]);
  const [parentId, setParentId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const buildKindGroup = useCallback(
    (targetKind: CategoryKind) => {
      const list = categories
        .filter((c) => !c.deletedAt && c.kind === targetKind && (showArchived ? c.isArchived : !c.isArchived))
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
      const top = list.filter((c) => !c.parentId);
      const children = new Map<string, Category[]>();
      for (const c of list) {
        if (c.parentId) {
          const arr = children.get(c.parentId) ?? [];
          arr.push(c);
          children.set(c.parentId, arr);
        }
      }
      const parentIds = new Set(top.map((p) => p.id));
      const orphans = list.filter((c) => c.parentId && !parentIds.has(c.parentId));
      return { filtered: list, topLevel: top, childrenByParent: children, orphanSubs: orphans };
    },
    [categories, showArchived],
  );

  const expenseGroup = useMemo(() => buildKindGroup('expense'), [buildKindGroup]);
  const incomeGroup = useMemo(() => buildKindGroup('income'), [buildKindGroup]);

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

  const getCategoryUsage = (catId: string) => {
    const txCount = transactions.filter((t) => !t.deletedAt && t.categoryId === catId).length;
    const budgetCount = budgets.filter((b) => !b.deletedAt && b.categoryIds.includes(catId)).length;
    const recurringCount = recurringRules.filter((r) => !r.deletedAt && r.categoryId === catId).length;
    const subCount = categories.filter((c) => !c.deletedAt && c.parentId === catId).length;
    return { txCount, budgetCount, recurringCount, subCount };
  };

  const buildUsageSummary = (usage: ReturnType<typeof getCategoryUsage>) => {
    const parts: string[] = [];
    if (usage.txCount > 0) parts.push(`${usage.txCount} ${usage.txCount === 1 ? 'transaction' : 'transactions'}`);
    if (usage.budgetCount > 0) parts.push(`${usage.budgetCount} ${usage.budgetCount === 1 ? 'budget' : 'budgets'}`);
    if (usage.recurringCount > 0) parts.push(`${usage.recurringCount} recurring ${usage.recurringCount === 1 ? 'rule' : 'rules'}`);
    if (usage.subCount > 0) parts.push(`${usage.subCount} ${usage.subCount === 1 ? 'subcategory' : 'subcategories'}`);
    return parts.join(', ');
  };

  const handleDeleteCategory = (cat: Category) => {
    haptics.selection();
    const usage = getCategoryUsage(cat.id);
    const summary = buildUsageSummary(usage);
    const message = summary
      ? `Used by ${summary}. Deleting will mark linked transactions as Uncategorized, remove linked budgets, and move subcategories to top-level. Archive it instead if you want to hide it without changing history.`
      : 'This will permanently remove this category. You can also archive it if you just want to hide it.';

    showConfirm({
      title: `Delete "${cat.name}"?`,
      message,
      confirmLabel: 'Delete Category',
      destructive: true,
      onConfirm: async () => {
        setDeleting(true);
        try {
          await deleteCategory(cat.id);
          haptics.warning();
          if (editing?.id === cat.id) {
            setSheetOpen(false);
          }
        } finally {
          setDeleting(false);
        }
      },
    });
  };

  const editingUsage = editing ? getCategoryUsage(editing.id) : null;
  const editingUsageSummary = editingUsage ? buildUsageSummary(editingUsage) : '';

  const renderCategoryRow = (cat: Category, isSub = false) => (
    <View key={cat.id} style={[styles.catRow, isSub && styles.subRow]}>
      <Pressable
        onPress={() => {
          haptics.selection();
          openEdit(cat);
        }}
        accessibilityRole="button"
        accessibilityLabel={`Edit ${cat.name}`}
        style={styles.catMainPress}
      >
        <IconBadge
          name={cat.icon}
          size={isSub ? 32 : 38}
          color={cat.color}
          backgroundColor={`${cat.color}1E`}
        />
        <View style={styles.catCopy}>
          <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]} numberOfLines={1}>
            {cat.name}
          </Text>
          {cat.isSystem || isSub ? (
            <View style={styles.catBadgeLine}>
              {cat.isSystem ? (
                <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                  Built-in
                </Text>
              ) : null}
              {isSub ? <Badge label="Sub" tone="accent" /> : null}
            </View>
          ) : null}
        </View>
      </Pressable>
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
        <Pressable
          onPress={() => handleDeleteCategory(cat)}
          accessibilityRole="button"
          accessibilityLabel={`Delete ${cat.name}`}
          style={[styles.iconActionBtn, { backgroundColor: colors.expenseSoft }]}
        >
          <Trash2 size={15} color={colors.expense} strokeWidth={1.9} />
        </Pressable>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ResponsiveHeader
        title="Categories"
        backFallback="/settings"
        hideBackOnDesktop
        maxWidth={860}
        right={<HeaderAddButton label="Add Category" onPress={openCreate} />}
      />

      <View style={[styles.segmentedBar, desktopContentStyle]}>
        <SegmentedControl
          options={[
            { value: 'expense', label: 'Expense' },
            { value: 'income', label: 'Income' },
          ]}
          value={kind}
          onChange={setKind}
        />
      </View>

      <View
        style={styles.pagerViewport}
        onLayout={(e) => {
          const w = Math.round(e.nativeEvent.layout.width);
          if (w > 0 && w !== pagerWidth) setPagerWidth(w);
        }}
      >
        <GestureDetector gesture={swipeGesture} touchAction="pan-y">
          <Animated.View
            style={[
              styles.pagerTrack,
              { width: pagerWidth * 2 },
              pagerTrackStyle,
            ]}
          >
            {(['expense', 'income'] as const).map((paneKind) => {
              const group = paneKind === 'expense' ? expenseGroup : incomeGroup;
              const paneStyle = paneKind === 'expense' ? expensePaneStyle : incomePaneStyle;
              return (
                <Animated.View
                  key={paneKind}
                  style={[styles.pagerPane, { width: pagerWidth }, paneStyle]}
                  pointerEvents={kind === paneKind ? 'auto' : 'none'}
                >
                  <ScrollView
                    contentContainerStyle={[styles.content, desktopContentStyle]}
                    showsVerticalScrollIndicator={false}
                    nestedScrollEnabled
                  >
                    <View style={styles.filterLine}>
                      <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary, letterSpacing: 0.7 }]}>
                        {showArchived
                          ? `ARCHIVED (${group.filtered.length})`
                          : `${paneKind === 'expense' ? 'EXPENSE' : 'INCOME'} CATEGORIES (${group.filtered.length})`}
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
                        <Archive size={13} color={showArchived ? colors.accent : colors.textSecondary} strokeWidth={2} />
                        <SelectionLabel
                          selected={showArchived}
                          style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '500' }]}
                          selectedStyle={{ color: colors.accent, fontWeight: '600' }}
                        >
                          {showArchived ? 'Archived' : 'Show Archived'}
                        </SelectionLabel>
                      </Pressable>
                    </View>

                    {group.topLevel.length === 0 && group.orphanSubs.length === 0 ? (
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
                        {group.topLevel.map((cat, idx) => {
                          const subs = group.childrenByParent.get(cat.id) ?? [];
                          const isLast = idx === group.topLevel.length - 1 && group.orphanSubs.length === 0;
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
                        {group.orphanSubs.map((sub, idx) => (
                          <React.Fragment key={sub.id}>
                            {renderCategoryRow(sub, true)}
                            {idx < group.orphanSubs.length - 1 && <Divider inset={64} />}
                          </React.Fragment>
                        ))}
                      </Card>
                    )}
                  </ScrollView>
                </Animated.View>
              );
            })}
          </Animated.View>
        </GestureDetector>
      </View>

      <BottomSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={editing ? 'Edit Category' : `New ${kind === 'expense' ? 'Expense' : 'Income'} Category`}
        footer={
          <View style={styles.sheetFooter}>
            {editing ? (
              <Button
                title={editing.isArchived ? 'Restore' : 'Archive'}
                variant="secondary"
                disabled={saving || deleting}
                onPress={async () => {
                  await handleToggleArchive(editing);
                  setSheetOpen(false);
                }}
                leftElement={
                  editing.isArchived ? (
                    <ArchiveRestore size={15} color={colors.accent} />
                  ) : (
                    <Archive size={15} color={colors.textSecondary} />
                  )
                }
              />
            ) : null}
            <Button
              title={editing ? 'Save Changes' : 'Create Category'}
              onPress={handleSave}
              loading={saving}
              disabled={deleting}
              style={{ flex: 1 }}
            />
          </View>
        }
      >
        <View style={styles.sheetBody}>
          {/* Live Category Preview */}
          <View
            style={[
              styles.previewCard,
              { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
            ]}
          >
            <IconBadge
              name={icon}
              size={40}
              iconSize={19}
              color={color}
              backgroundColor={`${color}1F`}
            />
            <View style={{ flex: 1 }}>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]} numberOfLines={1}>
                {name.trim() || 'Category Preview'}
              </Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, marginTop: 1 }]}>
                {parentId
                  ? `Subcategory of ${availableParents.find((p) => p.id === parentId)?.name ?? 'Parent'}`
                  : kind === 'expense'
                    ? 'Expense Category'
                    : 'Income Category'}
              </Text>
            </View>
          </View>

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

          {/* Parent Category (Unified Searchable Picker) */}
          <CategorySelectField
            label="Parent Category (Optional)"
            kind={kind}
            includeSubcategories={false}
            selectedId={parentId}
            excludeId={editing?.id ?? null}
            onSelect={setParentId}
            allowNone
            noneLabel="Top-Level (No Parent)"
          />

          {/* Vehicle Expense Option (for custom expense categories) */}
          {kind === 'expense' && !editing?.isSystem ? (
            <View
              style={[
                styles.sheetSection,
                {
                  backgroundColor: colors.surfaceSubtle,
                  borderColor: colors.border,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: SPACING.sm,
                },
              ]}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                  Vehicle expense
                </Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                  Auto-links transactions in this category to your car.
                </Text>
              </View>
              <AccentSwitch
                value={['car', 'fuel', 'wrench', 'parking'].includes(icon)}
                onValueChange={(next) => {
                  haptics.selection();
                  if (next) {
                    if (!['car', 'fuel', 'wrench', 'parking'].includes(icon)) {
                      setIcon('car');
                    }
                  } else if (['car', 'fuel', 'wrench', 'parking'].includes(icon)) {
                    setIcon('tag');
                  }
                }}
                accessibilityLabel="Vehicle expense category"
              />
            </View>
          ) : null}

          {/* Accent Color Swatches (2 neat rows of 6) */}
          <View style={[styles.sheetSection, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
              Accent Color
            </Text>
            <View style={styles.swatchGrid}>
              {CATEGORY_COLORS.map((hex) => {
                const selected = color === hex;
                return (
                  <View key={hex} style={styles.swatchCell}>
                    <Pressable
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
                  </View>
                );
              })}
            </View>
          </View>

          {/* Icon Picker (Clean 6-column aligned grid) */}
          <View style={[styles.sheetSection, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
              Icon
            </Text>
            <View style={styles.iconGrid}>
              {SELECTABLE_ICON_NAMES.map((iconName) => {
                const selected = icon === iconName;
                return (
                  <View key={iconName} style={styles.iconCell}>
                    <Pressable
                      onPress={() => {
                        haptics.selection();
                        setIcon(iconName);
                      }}
                      style={[
                        styles.iconOption,
                        {
                          backgroundColor: selected ? `${color}22` : colors.surface,
                          borderColor: selected ? color : colors.border,
                        },
                      ]}
                    >
                      <AppIcon name={iconName} size={18} color={selected ? color : colors.textSecondary} />
                    </Pressable>
                  </View>
                );
              })}
            </View>
          </View>

          {editing ? (
            <View style={[styles.sheetSection, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
              <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
                DELETE CATEGORY
              </Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 18 }]}>
                {editingUsageSummary
                  ? `Used by ${editingUsageSummary}. Deleting will mark linked transactions as Uncategorized and remove linked budgets.`
                  : 'Not used by any transactions or budgets. You can permanently remove this category.'}
              </Text>
              <Button
                title="Delete Category"
                variant="danger"
                size="sm"
                fullWidth
                loading={deleting}
                disabled={saving}
                onPress={() => handleDeleteCategory(editing)}
                leftElement={<Trash2 size={15} color={colors.expense} />}
              />
            </View>
          ) : null}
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
  segmentedBar: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.xs,
  },
  pagerViewport: {
    flex: 1,
    overflow: 'hidden',
  },
  pagerTrack: {
    flex: 1,
    flexDirection: 'row',
  },
  pagerPane: {
    flex: 1,
    height: '100%',
  },
  content: { padding: SPACING.md, paddingTop: SPACING.sm, paddingBottom: 56, gap: SPACING.md },
  filterLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingHorizontal: 2,
  },
  archivePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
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
  catMainPress: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    minWidth: 0,
  },
  catCopy: { flex: 1, minWidth: 0, gap: 3 },
  catBadgeLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowActions: { flexDirection: 'row', gap: 8 },
  sheetFooter: { flexDirection: 'row', gap: 10 },
  iconActionBtn: {
    width: 34,
    height: 34,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetBody: { gap: SPACING.md, paddingBottom: SPACING.sm },
  previewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  sheetSection: {
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.sm,
    gap: 10,
  },
  sheetSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  parentScrollRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  parentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  swatchGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 10,
  },
  swatchCell: {
    width: '16.666%',
    alignItems: 'center',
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
    rowGap: 8,
  },
  iconCell: {
    width: '16.666%',
    alignItems: 'center',
  },
  iconOption: {
    width: 42,
    height: 42,
    borderRadius: RADII.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
