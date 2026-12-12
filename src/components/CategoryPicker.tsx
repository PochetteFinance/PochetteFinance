import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Check, Search } from 'lucide-react-native';
import { Text, TextInput } from '@/components/Typography';
import { useFinanceStore } from '@/store/useFinanceStore';
import { TYPOGRAPHY, useTheme } from '@/theme';
import type { Category } from '@/types/domain';
import { AppIcon } from '@/utils/icons';

export function CategoryPicker({ visible, categories, selectedId, onSelect, onClose }: {
  visible: boolean;
  categories: readonly Category[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  const { colors, reducedMotion } = useTheme();
  const transactions = useFinanceStore(state => state.transactions);
  const [query, setQuery] = useState('');
  const frequent = useMemo(() => {
    if (!visible) return [];
    const counts = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.deletedAt || !tx.categoryId) continue;
      counts.set(tx.categoryId, (counts.get(tx.categoryId) ?? 0) + 1);
    }
    return categories.filter(category => counts.has(category.id))
      .sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0))
      .slice(0, 5);
  }, [visible, categories, transactions]);
  const search = query.trim().toLocaleLowerCase();
  const all = [...categories].filter(item => item.name.toLocaleLowerCase().includes(search))
    .sort((a, b) => a.name.localeCompare(b.name));
  function close() {
    setQuery('');
    onClose();
  }
  function rows(items: readonly Category[]) {
    return items.map(category => (
      <Pressable key={category.id} accessibilityRole="button"
        accessibilityState={{ selected: selectedId === category.id }}
        onPress={() => { setQuery(''); onSelect(category.id); }}
        style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.accentSoft }]}>
        <AppIcon name={category.icon} size={21} color={colors.textSecondary} />
        <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, flex: 1 }]}>{category.name}</Text>
        {selectedId === category.id && <Check size={20} color={colors.accent} />}
      </Pressable>
    ));
  }
  return (
    <Modal visible={visible} animationType={reducedMotion ? 'none' : 'slide'} onRequestClose={close}>
      <SafeAreaView style={[styles.page, { backgroundColor: colors.background }]}>
        <View style={styles.header}>
          <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Back" style={styles.back}>
            <ArrowLeft size={22} color={colors.textPrimary} />
          </Pressable>
          <Text style={[TYPOGRAPHY.pageTitle, { color: colors.textPrimary }]}>Categories</Text>
        </View>
        <View style={[styles.search, { borderColor: colors.border }]}>
          <Search size={18} color={colors.textSecondary} />
          <TextInput accessibilityLabel="Search categories" placeholder="Search categories"
            placeholderTextColor={colors.textTertiary} value={query} onChangeText={setQuery}
            style={[TYPOGRAPHY.body, { color: colors.textPrimary, flex: 1 }]} />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          {!search && frequent.length > 0 && <>
            <Text style={[TYPOGRAPHY.headline, styles.section, { color: colors.textPrimary }]}>Most frequent</Text>
            {rows(frequent)}
          </>}
          <Text style={[TYPOGRAPHY.headline, styles.section, { color: colors.textPrimary }]}>
            {search ? 'Search results' : 'All categories'}
          </Text>
          {rows(all)}
          {all.length === 0 && <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>No categories found.</Text>}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  header: { paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  search: { marginHorizontal: 20, borderWidth: 1, borderRadius: 24, minHeight: 48, gap: 10, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center' },
  content: { padding: 20 },
  section: { marginBottom: 8, marginTop: 12 },
  row: { minHeight: 52, paddingHorizontal: 8, alignItems: 'center', flexDirection: 'row', gap: 14, borderRadius: 12 },
});
