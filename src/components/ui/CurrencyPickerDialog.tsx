import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Check, Search, X } from 'lucide-react-native';
import { Text, TextInput } from '@/components/Typography';
import { AppDialog } from './AppDialog';
import { ALL_CURRENCY_LIST, FEATURED_CURRENCIES, getCurrencyInfo } from '@/utils/currencies';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';

export interface CurrencyPickerDialogProps {
  visible: boolean;
  value: string;
  title?: string;
  onSelect: (code: string) => void;
  onClose: () => void;
}

export function CurrencyPickerDialog({
  visible,
  value,
  title = 'Currency',
  onSelect,
  onClose,
}: CurrencyPickerDialogProps) {
  const { colors } = useTheme();
  const [query, setQuery] = useState('');

  const activeCode = value.toUpperCase();

  const { featured, others, filtered } = useMemo(() => {
    const featuredSet = new Set(FEATURED_CURRENCIES);
    const featuredList = FEATURED_CURRENCIES.map((c) => getCurrencyInfo(c));
    const otherList = ALL_CURRENCY_LIST.filter((c) => !featuredSet.has(c.code));
    const q = query.trim().toLowerCase();
    if (!q) {
      return { featured: featuredList, others: otherList, filtered: null };
    }
    const allOrdered = [...featuredList, ...otherList];
    const matches = allOrdered.filter((c) => {
      if (c.code.toLowerCase().includes(q)) return true;
      if (c.name.toLowerCase().includes(q)) return true;
      if (c.symbol.toLowerCase().includes(q)) return true;
      if (c.code === 'LBP' && (q === 'll' || q === 'l.l' || q === 'l.l.')) return true;
      return false;
    });
    return { featured: featuredList, others: otherList, filtered: matches };
  }, [query]);

  const handleClose = () => {
    setQuery('');
    onClose();
  };

  const handlePick = (code: string) => {
    haptics.selection();
    setQuery('');
    onSelect(code);
    onClose();
  };

  return (
    <AppDialog visible={visible} onClose={handleClose} title={title}>
      <View style={styles.root}>
        {/* Clean compact search bar */}
        <View
          style={[
            styles.searchBox,
            { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
          ]}
        >
          <Search size={15} color={colors.textTertiary} strokeWidth={2} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search USD, Euro, LBP…"
            placeholderTextColor={colors.textTertiary}
            autoCapitalize="none"
            autoCorrect={false}
            style={[TYPOGRAPHY.callout, styles.searchInput, { color: colors.textPrimary }]}
          />
          {query.length > 0 ? (
            <Pressable
              onPress={() => setQuery('')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
            >
              <X size={15} color={colors.textTertiary} strokeWidth={2} />
            </Pressable>
          ) : null}
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {filtered ? (
            filtered.length === 0 ? (
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  { color: colors.textTertiary, textAlign: 'center', paddingVertical: SPACING.lg },
                ]}
              >
                No matching currencies
              </Text>
            ) : (
              filtered.map((info, idx) => {
                const active = activeCode === info.code;
                const isLast = idx === filtered.length - 1;
                return (
                  <React.Fragment key={info.code}>
                    <Pressable
                      onPress={() => handlePick(info.code)}
                      style={({ pressed }) => [
                        styles.row,
                        (active || pressed) && {
                          backgroundColor: active ? colors.surfaceSubtle : colors.surfacePressed,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.symbolCol,
                          TYPOGRAPHY.callout,
                          { color: active ? colors.accent : colors.textSecondary, fontWeight: '700' },
                        ]}
                        numberOfLines={1}
                      >
                        {info.symbol}
                      </Text>
                      <View style={styles.copyCol}>
                        <Text
                          style={[
                            TYPOGRAPHY.callout,
                            { color: colors.textPrimary, fontWeight: active ? '600' : '500' },
                          ]}
                          numberOfLines={1}
                        >
                          {info.code}
                        </Text>
                        <Text
                          style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}
                          numberOfLines={1}
                        >
                          {info.name}
                        </Text>
                      </View>
                      {active ? <Check size={16} color={colors.accent} strokeWidth={2.5} /> : null}
                    </Pressable>
                    {!isLast ? (
                      <View style={[styles.divider, { backgroundColor: colors.hairline }]} />
                    ) : null}
                  </React.Fragment>
                );
              })
            )
          ) : (
            <>
              {/* Popular 3x2 quick grid */}
              <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
                POPULAR
              </Text>
              <View style={styles.popularGrid}>
                {featured.map((info) => {
                  const active = activeCode === info.code;
                  return (
                    <Pressable
                      key={info.code}
                      onPress={() => handlePick(info.code)}
                      style={({ pressed }) => [
                        styles.popularChip,
                        {
                          backgroundColor: active
                            ? colors.accentSoft
                            : pressed
                              ? colors.surfacePressed
                              : colors.surfaceSubtle,
                          borderColor: active ? colors.accent : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          TYPOGRAPHY.callout,
                          {
                            color: active ? colors.accent : colors.textPrimary,
                            fontWeight: '700',
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {info.code}
                      </Text>
                      <Text
                        style={[
                          TYPOGRAPHY.caption,
                          { color: active ? colors.accent : colors.textTertiary },
                        ]}
                        numberOfLines={1}
                      >
                        {info.symbol}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* All other currencies */}
              <Text
                style={[
                  TYPOGRAPHY.eyebrow,
                  styles.sectionLabel,
                  { color: colors.textTertiary, marginTop: SPACING.sm },
                ]}
              >
                ALL CURRENCIES
              </Text>
              {others.map((info, idx) => {
                const active = activeCode === info.code;
                const isLast = idx === others.length - 1;
                return (
                  <React.Fragment key={info.code}>
                    <Pressable
                      onPress={() => handlePick(info.code)}
                      style={({ pressed }) => [
                        styles.row,
                        (active || pressed) && {
                          backgroundColor: active ? colors.surfaceSubtle : colors.surfacePressed,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.symbolCol,
                          TYPOGRAPHY.callout,
                          { color: active ? colors.accent : colors.textSecondary, fontWeight: '700' },
                        ]}
                        numberOfLines={1}
                      >
                        {info.symbol}
                      </Text>
                      <View style={styles.copyCol}>
                        <Text
                          style={[
                            TYPOGRAPHY.callout,
                            { color: colors.textPrimary, fontWeight: active ? '600' : '500' },
                          ]}
                          numberOfLines={1}
                        >
                          {info.code}
                        </Text>
                        <Text
                          style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}
                          numberOfLines={1}
                        >
                          {info.name}
                        </Text>
                      </View>
                      {active ? <Check size={16} color={colors.accent} strokeWidth={2.5} /> : null}
                    </Pressable>
                    {!isLast ? (
                      <View style={[styles.divider, { backgroundColor: colors.hairline }]} />
                    ) : null}
                  </React.Fragment>
                );
              })}
            </>
          )}
        </ScrollView>
      </View>
    </AppDialog>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: SPACING.sm,
  },
  searchBox: {
    height: 40,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 0,
  },
  scroll: {
    maxHeight: 310,
  },
  scrollContent: {
    gap: 2,
  },
  sectionLabel: {
    marginBottom: 6,
    marginLeft: 2,
    letterSpacing: 0.6,
  },
  popularGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 4,
  },
  popularChip: {
    width: '31%',
    flexGrow: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 8,
    paddingVertical: 11,
    borderRadius: RADII.md,
  },
  symbolCol: {
    width: 34,
    textAlign: 'center',
  },
  copyCol: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 8,
  },
});
