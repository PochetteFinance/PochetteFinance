import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { ArrowLeft, Check, ChevronRight, Layers, Search, SlidersHorizontal, X } from 'lucide-react-native';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { Text, TextInput } from '@/components/Typography';
import { IconBadge } from '@/components/ui';
import { useResponsive } from '@/hooks/useResponsive';
import { useFinanceStore } from '@/store/useFinanceStore';
import { getElevation, RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import type { Category, CategoryKind } from '@/types/domain';
import { haptics } from '@/utils/haptics';

/**
 * Single source of truth for active categories across the app,
 * ordered by recent usage then sortOrder.
 * Includes subcategories by default unless `includeSubcategories: false` is passed.
 */
export function useVisibleCategories(
  kind: CategoryKind | 'all' = 'all',
  options?: { includeSubcategories?: boolean },
): Category[] {
  const categories = useFinanceStore((s) => s.categories);
  const recentCategoryIds = useFinanceStore((s) => s.settings.recentCategoryIds);
  const includeSubcategories = options?.includeSubcategories ?? true;

  return useMemo(() => {
    const recentOrder = new Map<string, number>();
    recentCategoryIds.forEach((id, idx) => recentOrder.set(id, idx));

    return categories
      .filter(
        (c) =>
          !c.deletedAt &&
          !c.isArchived &&
          (includeSubcategories || !c.parentId) &&
          (kind === 'all' || c.kind === kind),
      )
      .sort((a, b) => {
        const ra = recentOrder.get(a.id);
        const rb = recentOrder.get(b.id);
        if (ra !== undefined && rb !== undefined) return ra - rb;
        if (ra !== undefined) return -1;
        if (rb !== undefined) return 1;
        return a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);
      });
  }, [categories, includeSubcategories, kind, recentCategoryIds]);
}

export interface CategoryPickerProps {
  visible: boolean;
  /** Optional explicit list; when omitted, pulls directly from useVisibleCategories(kind). */
  categories?: readonly Category[];
  kind?: CategoryKind | 'all';
  includeSubcategories?: boolean;
  selectedId: string | null;
  excludeId?: string | null;
  onSelect: (id: string) => void;
  onSelectNone?: () => void;
  allowNone?: boolean;
  noneLabel?: string;
  onClose: () => void;
}

export function CategoryPicker({
  visible,
  categories: providedCategories,
  kind = 'all',
  includeSubcategories = true,
  selectedId,
  excludeId = null,
  onSelect,
  onSelectNone,
  allowNone = false,
  noneLabel = 'Overall',
  onClose,
}: CategoryPickerProps) {
  const { colors, isDark, reducedMotion } = useTheme();
  const { isWideLayout, width: windowWidth, height: windowHeight } = useResponsive();
  const allStoreCategories = useFinanceStore((state) => state.categories);
  const transactions = useFinanceStore((state) => state.transactions);
  const storeCategories = useVisibleCategories(kind, { includeSubcategories });
  const categories = useMemo(() => {
    const base = providedCategories ?? storeCategories;
    return excludeId ? base.filter((c) => c.id !== excludeId) : base;
  }, [excludeId, providedCategories, storeCategories]);
  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of allStoreCategories) {
      if (!c.deletedAt) map.set(c.id, c.name);
    }
    return map;
  }, [allStoreCategories]);
  const [query, setQuery] = useState('');

  const frequent = useMemo(() => {
    if (!visible) return [];
    const counts = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.deletedAt) continue;
      if (tx.categoryId) counts.set(tx.categoryId, (counts.get(tx.categoryId) ?? 0) + 1);
      if (tx.subcategoryId) counts.set(tx.subcategoryId, (counts.get(tx.subcategoryId) ?? 0) + 1);
    }
    return categories
      .filter((category) => counts.has(category.id))
      .sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0))
      .slice(0, 5);
  }, [visible, categories, transactions]);

  const search = query.trim().toLocaleLowerCase();
  const all = useMemo(() => {
    if (search) {
      return [...categories]
        .filter((item) => {
          const parentName = item.parentId ? categoryNameById.get(item.parentId) : undefined;
          return (
            item.name.toLocaleLowerCase().includes(search) ||
            (parentName ? parentName.toLocaleLowerCase().includes(search) : false)
          );
        })
        .sort((a, b) => a.name.localeCompare(b.name));
    }

    const parents = categories
      .filter((c) => !c.parentId)
      .sort((a, b) => a.name.localeCompare(b.name));
    const parentIds = new Set(parents.map((p) => p.id));
    const childrenByParent = new Map<string, Category[]>();
    const orphans: Category[] = [];

    for (const c of categories) {
      if (!c.parentId) continue;
      if (parentIds.has(c.parentId)) {
        const list = childrenByParent.get(c.parentId) ?? [];
        list.push(c);
        childrenByParent.set(c.parentId, list);
      } else {
        orphans.push(c);
      }
    }

    const ordered: Category[] = [];
    for (const parent of parents) {
      ordered.push(parent);
      const children = childrenByParent.get(parent.id);
      if (children) {
        children.sort((a, b) => a.name.localeCompare(b.name));
        ordered.push(...children);
      }
    }
    orphans.sort((a, b) => a.name.localeCompare(b.name));
    ordered.push(...orphans);
    return ordered;
  }, [categories, categoryNameById, search]);

  function close() {
    setQuery('');
    onClose();
  }

  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setQuery('');
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible, onClose]);

  function renderItems(items: readonly Category[], indentSubcategories = false) {
    if (isWideLayout) {
      return (
        <View style={styles.wideGrid}>
          {items.map((category) => {
            const selected = selectedId === category.id;
            const parentName = category.parentId ? categoryNameById.get(category.parentId) : null;
            return (
              <Pressable
                key={category.id}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => {
                  haptics.selection();
                  setQuery('');
                  onSelect(category.id);
                }}
                style={({ pressed, hovered }) => [
                  styles.wideGridItem,
                  {
                    backgroundColor: selected
                      ? colors.accentSoft
                      : pressed
                        ? colors.surfacePressed
                        : hovered
                          ? colors.surfaceElevated
                          : colors.surfaceSubtle,
                    borderColor: selected ? colors.accent : colors.border,
                  },
                ]}
              >
                <IconBadge
                  name={category.icon}
                  size={34}
                  iconSize={16}
                  color={category.color}
                  backgroundColor={`${category.color}1F`}
                />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text
                    style={[
                      TYPOGRAPHY.callout,
                      { color: colors.textPrimary, fontWeight: selected ? '600' : '500' },
                    ]}
                    numberOfLines={1}
                  >
                    {category.name}
                  </Text>
                  {parentName ? (
                    <Text
                      style={[TYPOGRAPHY.caption, { color: colors.textTertiary, fontSize: 11 }]}
                      numberOfLines={1}
                    >
                      {parentName}
                    </Text>
                  ) : null}
                </View>
                {selected ? <Check size={16} color={colors.accent} strokeWidth={2.4} /> : null}
              </Pressable>
            );
          })}
        </View>
      );
    }

    return items.map((category) => {
      const selected = selectedId === category.id;
      const isSub = Boolean(category.parentId);
      const parentName = category.parentId ? categoryNameById.get(category.parentId) : null;
      return (
        <Pressable
          key={category.id}
          accessibilityRole="button"
          accessibilityState={{ selected }}
          onPress={() => {
            haptics.selection();
            setQuery('');
            onSelect(category.id);
          }}
          style={({ pressed }) => [
            styles.row,
            indentSubcategories && isSub && styles.subRow,
            selected && { backgroundColor: colors.accentSoft },
            pressed && { backgroundColor: colors.surfacePressed },
          ]}
        >
          <IconBadge
            name={category.icon}
            size={indentSubcategories && isSub ? 32 : 36}
            iconSize={indentSubcategories && isSub ? 15 : 17}
            color={category.color}
            backgroundColor={`${category.color}1A`}
          />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]} numberOfLines={1}>
              {category.name}
            </Text>
            {parentName ? (
              <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]} numberOfLines={1}>
                {parentName}
              </Text>
            ) : null}
          </View>
          {selected && <Check size={19} color={colors.accent} strokeWidth={2.2} />}
        </Pressable>
      );
    });
  }

  if (isWideLayout) {
    const dialogWidth = Math.min(680, Math.max(520, windowWidth - 48));
    const dialogHeight = Math.min(620, Math.max(380, Math.round(windowHeight * 0.86)));

    return (
      <Modal
        visible={visible}
        transparent
        animationType={reducedMotion ? 'none' : 'fade'}
        onRequestClose={close}
      >
        <View style={[styles.wideModalOverlay, { backgroundColor: colors.scrim }]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={close}
            accessibilityRole="button"
            accessibilityLabel="Close categories"
          />
          <View
            style={[
              styles.wideDialog,
              getElevation(3, isDark),
              {
                width: dialogWidth,
                height: dialogHeight,
                backgroundColor: colors.background,
                borderColor: colors.borderStrong,
              },
            ]}
          >
            <View style={[styles.wideHeader, { borderBottomColor: colors.hairline }]}>
              <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary, fontWeight: '700', flex: 1 }]}>
                Categories
              </Text>
              <Pressable
                onPress={() => {
                  haptics.selection();
                  close();
                  router.push('/settings/categories');
                }}
                accessibilityRole="button"
                accessibilityLabel="Manage categories"
                style={({ pressed, hovered }) => [
                  styles.manageBtn,
                  {
                    backgroundColor: pressed
                      ? colors.surfacePressed
                      : hovered
                        ? colors.surfaceElevated
                        : colors.surfaceSubtle,
                    borderColor: colors.border,
                  },
                ]}
              >
                <SlidersHorizontal size={14} color={colors.textSecondary} strokeWidth={2} />
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                  Manage
                </Text>
              </Pressable>
              <Pressable
                onPress={close}
                accessibilityRole="button"
                accessibilityLabel="Close"
                style={({ pressed, hovered }) => [
                  styles.wideCloseBtn,
                  {
                    backgroundColor: pressed
                      ? colors.surfacePressed
                      : hovered
                        ? colors.surfaceElevated
                        : colors.surfaceSubtle,
                  },
                ]}
              >
                <X size={18} color={colors.textPrimary} strokeWidth={2} />
              </Pressable>
            </View>

            <View style={styles.wideSearchWrap}>
              <View
                style={[
                  styles.wideSearch,
                  { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                ]}
              >
                <Search size={16} color={colors.textTertiary} />
                <TextInput
                  accessibilityLabel="Search categories"
                  placeholder="Search categories..."
                  placeholderTextColor={colors.textTertiary}
                  value={query}
                  onChangeText={setQuery}
                  style={[
                    TYPOGRAPHY.callout,
                    styles.wideSearchInput,
                    { color: colors.textPrimary },
                  ]}
                />
                {query.length > 0 ? (
                  <Pressable
                    onPress={() => setQuery('')}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Clear search"
                  >
                    <X size={15} color={colors.textTertiary} />
                  </Pressable>
                ) : null}
              </View>
            </View>

            <ScrollView
              style={styles.wideScroll}
              contentContainerStyle={styles.wideScrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator
            >
              {allowNone && !search ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: selectedId === null }}
                  onPress={() => {
                    haptics.selection();
                    setQuery('');
                    onSelectNone?.();
                    onClose();
                  }}
                  style={({ pressed, hovered }) => [
                    styles.wideGridItem,
                    styles.wideNoneItem,
                    {
                      backgroundColor:
                        selectedId === null
                          ? colors.accentSoft
                          : pressed
                            ? colors.surfacePressed
                            : hovered
                              ? colors.surfaceElevated
                              : colors.surfaceSubtle,
                      borderColor: selectedId === null ? colors.accent : colors.border,
                    },
                  ]}
                >
                  <View style={[styles.noneBadge, { backgroundColor: colors.surface }]}>
                    <Layers size={16} color={colors.textSecondary} strokeWidth={1.8} />
                  </View>
                  <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600', flex: 1 }]}>
                    {noneLabel}
                  </Text>
                  {selectedId === null ? <Check size={16} color={colors.accent} strokeWidth={2.4} /> : null}
                </Pressable>
              ) : null}

              {!search && frequent.length > 0 ? (
                <View style={styles.wideSectionBlock}>
                  <Text style={[TYPOGRAPHY.eyebrow, styles.wideSectionTitle, { color: colors.textTertiary }]}>
                    MOST FREQUENT
                  </Text>
                  {renderItems(frequent)}
                </View>
              ) : null}

              <View style={styles.wideSectionBlock}>
                <Text style={[TYPOGRAPHY.eyebrow, styles.wideSectionTitle, { color: colors.textTertiary }]}>
                  {search ? `SEARCH RESULTS (${all.length})` : `ALL CATEGORIES (${all.length})`}
                </Text>
                {all.length > 0 ? (
                  renderItems(all)
                ) : (
                  <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>
                    No categories found.
                  </Text>
                )}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    );
  }

  return (
    <Modal visible={visible} animationType={reducedMotion ? 'none' : 'slide'} onRequestClose={close}>
      <SafeAreaView style={[styles.page, { backgroundColor: colors.background }]}>
        <View style={styles.header}>
          <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Back" style={styles.back}>
            <ArrowLeft size={22} color={colors.textPrimary} />
          </Pressable>
          <Text style={[TYPOGRAPHY.pageTitle, { color: colors.textPrimary, flex: 1 }]}>Categories</Text>
          <Pressable
            onPress={() => {
              haptics.selection();
              close();
              router.push('/settings/categories');
            }}
            accessibilityRole="button"
            accessibilityLabel="Manage categories"
            style={[styles.manageBtn, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}
          >
            <SlidersHorizontal size={14} color={colors.textSecondary} strokeWidth={2} />
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
              Manage
            </Text>
          </Pressable>
        </View>

        <View style={[styles.search, { borderColor: colors.border }]}>
          <Search size={18} color={colors.textSecondary} />
          <TextInput
            accessibilityLabel="Search categories"
            placeholder="Search categories"
            placeholderTextColor={colors.textTertiary}
            value={query}
            onChangeText={setQuery}
            style={[TYPOGRAPHY.body, { color: colors.textPrimary, flex: 1 }]}
          />
        </View>

        <KeyboardAwareScrollView
          style={styles.mobileScroll}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
        >
          {allowNone && !search ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: selectedId === null }}
              onPress={() => {
                haptics.selection();
                setQuery('');
                onSelectNone?.();
                onClose();
              }}
              style={({ pressed }) => [
                styles.row,
                selectedId === null && { backgroundColor: colors.accentSoft },
                pressed && { backgroundColor: colors.surfacePressed },
              ]}
            >
              <View style={[styles.noneBadge, { backgroundColor: colors.surfaceSubtle }]}>
                <Layers size={17} color={colors.textSecondary} strokeWidth={1.8} />
              </View>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, flex: 1 }]}>
                {noneLabel}
              </Text>
              {selectedId === null && <Check size={19} color={colors.accent} strokeWidth={2.2} />}
            </Pressable>
          ) : null}

          {!search && frequent.length > 0 && (
            <>
              <Text style={[TYPOGRAPHY.headline, styles.section, { color: colors.textPrimary }]}>
                Most frequent
              </Text>
              {renderItems(frequent)}
            </>
          )}

          <Text style={[TYPOGRAPHY.headline, styles.section, { color: colors.textPrimary }]}>
            {search ? 'Search results' : 'All categories'}
          </Text>
          {renderItems(all, !search)}
          {all.length === 0 && (
            <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>No categories found.</Text>
          )}
        </KeyboardAwareScrollView>
      </SafeAreaView>
    </Modal>
  );
}

export interface CategorySelectFieldProps {
  label?: string;
  kind?: CategoryKind | 'all';
  includeSubcategories?: boolean;
  selectedId: string | null;
  excludeId?: string | null;
  onSelect: (id: string | null) => void;
  allowNone?: boolean;
  noneLabel?: string;
  placeholder?: string;
}

/**
 * Unified category selector trigger row + modal picker used across
 * Add Transaction, Edit Transaction, Budgets, Recurring Rules, and Category Manager.
 */
export function CategorySelectField({
  label = 'Category',
  kind = 'all',
  includeSubcategories = true,
  selectedId,
  excludeId = null,
  onSelect,
  allowNone = false,
  noneLabel = 'Overall Budget',
  placeholder = 'Choose category',
}: CategorySelectFieldProps) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const allStoreCategories = useFinanceStore((s) => s.categories);
  const allCategories = useVisibleCategories(kind, { includeSubcategories });
  const categories = useMemo(
    () => (excludeId ? allCategories.filter((c) => c.id !== excludeId) : allCategories),
    [allCategories, excludeId],
  );
  const selected = categories.find((c) => c.id === selectedId) ?? null;
  const selectedParentName = selected?.parentId
    ? allStoreCategories.find((c) => c.id === selected.parentId && !c.deletedAt)?.name ?? null
    : null;

  return (
    <View style={{ gap: 6 }}>
      {label ? (
        <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
          {label}
        </Text>
      ) : null}
      <Pressable
        onPress={() => {
          haptics.selection();
          setOpen(true);
        }}
        accessibilityRole="button"
        accessibilityLabel={`Select ${label.toLowerCase()}`}
        style={[
          styles.selectRow,
          { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
        ]}
      >
        {selected ? (
          <IconBadge
            name={selected.icon}
            size={34}
            iconSize={16}
            color={selected.color}
            backgroundColor={`${selected.color}1F`}
          />
        ) : (
          <View style={[styles.noneBadge, { backgroundColor: colors.surface }]}>
            <Layers size={16} color={colors.textSecondary} strokeWidth={1.8} />
          </View>
        )}
        <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, flex: 1 }]} numberOfLines={1}>
          {selected
            ? selectedParentName
              ? `${selectedParentName} · ${selected.name}`
              : selected.name
            : allowNone
              ? noneLabel
              : placeholder}
        </Text>
        <ChevronRight size={17} color={colors.textTertiary} strokeWidth={2} />
      </Pressable>

      <CategoryPicker
        visible={open}
        categories={categories}
        kind={kind}
        includeSubcategories={includeSubcategories}
        selectedId={selectedId}
        excludeId={excludeId}
        allowNone={allowNone}
        noneLabel={noneLabel}
        onClose={() => setOpen(false)}
        onSelect={(id) => {
          onSelect(id);
          setOpen(false);
        }}
        onSelectNone={() => {
          onSelect(null);
          setOpen(false);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, minHeight: 0 },
  mobileScroll: { flex: 1, minHeight: 0 },
  wideModalOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.lg,
  },
  wideDialog: {
    borderRadius: RADII.xl,
    borderWidth: 1,
    overflow: 'hidden',
  },
  wideHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  wideCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wideSearchWrap: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.xs,
  },
  wideSearch: {
    height: 42,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  wideSearchInput: {
    flex: 1,
    height: '100%',
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}),
  },
  wideScroll: {
    flex: 1,
    minHeight: 0,
  },
  wideScrollContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.lg,
    gap: SPACING.md,
  },
  wideSectionBlock: {
    gap: SPACING.xs,
  },
  wideSectionTitle: {
    letterSpacing: 0.8,
  },
  wideGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  wideGridItem: {
    width: '48.5%',
    flexGrow: 0,
    minHeight: 52,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: RADII.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  wideNoneItem: {
    width: '100%',
  },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  manageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  search: {
    marginHorizontal: 20,
    borderWidth: 1,
    borderRadius: 24,
    minHeight: 48,
    gap: 10,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
  },
  content: { padding: 20 },
  section: { marginBottom: 8, marginTop: 12 },
  row: {
    minHeight: 52,
    paddingHorizontal: 8,
    alignItems: 'center',
    flexDirection: 'row',
    gap: 14,
    borderRadius: 12,
  },
  subRow: {
    paddingLeft: 32,
  },
  noneBadge: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
