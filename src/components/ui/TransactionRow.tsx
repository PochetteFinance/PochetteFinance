import React, { useRef } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';
import {
  ArrowLeftRight,
  Car,
  Check,
  Pencil,
  Repeat,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react-native';
import type { Account, Category, Transaction } from '@/types/domain';
import { useTheme, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { formatMoney } from '@/utils/money';
import { formatTime } from '@/utils/date';
import { haptics } from '@/utils/haptics';
import { IconBadge } from './Primitives';

export interface TransactionRowProps {
  transaction: Transaction;
  category?: Category | null;
  account?: Account | null;
  toAccount?: Account | null;
  baseCurrency: string;
  masked?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  selectable?: boolean;
  selected?: boolean;
  showDivider?: boolean;
}

export const TransactionRow = React.memo(function TransactionRow({
  transaction,
  category,
  account,
  toAccount,
  baseCurrency,
  masked = false,
  onPress,
  onLongPress,
  onEdit,
  onDelete,
  selectable = false,
  selected = false,
  showDivider = false,
}: TransactionRowProps) {
  const { colors } = useTheme();
  const swipeableRef = useRef<SwipeableMethods>(null);

  const isIncome = transaction.type === 'income';
  const isTransfer = transaction.type === 'transfer';
  const isAdjustment = transaction.type === 'adjustment';

  const signedMinor = isIncome
    ? transaction.amountMinor
    : isAdjustment
      ? (transaction.adjustmentSign ?? 1) * transaction.amountMinor
      : transaction.type === 'expense'
        ? -transaction.amountMinor
        : transaction.amountMinor;

  const amountColor = isIncome
    ? colors.income
    : isTransfer
      ? colors.transfer
      : isAdjustment
        ? colors.textSecondary
        : colors.textPrimary;

  const formattedAmount = formatMoney(signedMinor, transaction.currencyCode, {
    showSign: isIncome || isAdjustment,
    masked,
  });

  const isForeign =
    transaction.currencyCode.toUpperCase() !== baseCurrency.toUpperCase();

  const convertedLabel = isForeign
    ? transaction.convertedBaseAmountMinor !== null
      ? `≈ ${formatMoney(
          transaction.type === 'expense'
            ? -transaction.convertedBaseAmountMinor
            : transaction.convertedBaseAmountMinor,
          baseCurrency,
          { masked },
        )}`
      : 'No FX rate'
    : null;

  const primaryTitle =
    transaction.merchant.trim() ||
    (isTransfer
      ? `Transfer${toAccount ? ` to ${toAccount.name}` : ''}`
      : isAdjustment
        ? 'Balance Reconciliation'
        : category?.name ?? 'Transaction');

  const subtitleParts: string[] = [];
  if (isTransfer && account && toAccount) {
    subtitleParts.push(`${account.name} → ${toAccount.name}`);
  } else if (account) {
    subtitleParts.push(account.name);
  }
  if (category && transaction.merchant.trim() && !isTransfer && !isAdjustment) {
    subtitleParts.push(category.name);
  }
  subtitleParts.push(formatTime(transaction.occurredAt));

  const renderLeading = () => {
    if (selectable) {
      return (
        <View
          style={[
            styles.checkbox,
            {
              backgroundColor: selected ? colors.accent : 'transparent',
              borderColor: selected ? colors.accent : colors.borderStrong,
            },
          ]}
        >
          {selected ? <Check size={14} color={colors.onAccent} strokeWidth={2.6} /> : null}
        </View>
      );
    }

    if (isTransfer) {
      return (
        <View style={[styles.specialIcon, { backgroundColor: colors.transferSoft }]}>
          <ArrowLeftRight size={18} color={colors.transfer} strokeWidth={2} />
        </View>
      );
    }

    if (isAdjustment) {
      return (
        <View style={[styles.specialIcon, { backgroundColor: colors.surfaceSubtle }]}>
          <SlidersHorizontal size={17} color={colors.textSecondary} strokeWidth={2} />
        </View>
      );
    }

    return (
      <IconBadge
        name={category?.icon ?? 'tag'}
        size={40}
        color={category?.color ?? colors.textSecondary}
        backgroundColor={
          category?.color ? `${category.color}1C` : colors.surfaceSubtle
        }
      />
    );
  };

  const rowContent = (
    <Pressable
      onPress={() => {
        haptics.selection();
        onPress?.();
      }}
      onLongPress={() => {
        haptics.medium();
        onLongPress?.();
      }}
      accessibilityRole="button"
      accessibilityLabel={`${primaryTitle}, ${formattedAmount}`}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: selected
            ? colors.accentSoft
            : pressed
              ? colors.surfacePressed
              : colors.surface,
        },
      ]}
    >
      {renderLeading()}

      <View style={styles.center}>
        <View style={styles.titleRow}>
          <Text
            style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, flexShrink: 1 }]}
            numberOfLines={1}
          >
            {primaryTitle}
          </Text>
          {transaction.recurringId ? (
            <Repeat size={12} color={colors.textTertiary} strokeWidth={2} />
          ) : null}
          {transaction.vehicleId ? (
            <Car size={12} color={colors.textTertiary} strokeWidth={2} />
          ) : null}
        </View>
        <Text
          style={[TYPOGRAPHY.caption, { color: colors.textTertiary, marginTop: 2 }]}
          numberOfLines={1}
        >
          {subtitleParts.join(' · ')}
        </Text>
      </View>

      <View style={styles.right}>
        <Text
          style={[TYPOGRAPHY.amountMd, { color: amountColor }]}
          numberOfLines={1}
        >
          {formattedAmount}
        </Text>
        {convertedLabel ? (
          <Text
            style={[
              styles.convertedText,
              {
                color:
                  transaction.convertedBaseAmountMinor === null
                    ? colors.warning
                    : colors.textTertiary,
              },
            ]}
            numberOfLines={1}
          >
            {convertedLabel}
          </Text>
        ) : null}
      </View>

      {/* Clean quick actions on Web where horizontal swipe isn't native */}
      {Platform.OS === 'web' && !selectable && (onEdit || onDelete) ? (
        <View style={styles.webActions}>
          {onEdit ? (
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                onEdit();
              }}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Edit transaction"
              style={[styles.webActionBtn, { backgroundColor: colors.surfaceSubtle }]}
            >
              <Pencil size={13} color={colors.textSecondary} />
            </Pressable>
          ) : null}
          {onDelete ? (
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Delete transaction"
              style={[styles.webActionBtn, { backgroundColor: colors.expenseSoft }]}
            >
              <Trash2 size={13} color={colors.expense} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </Pressable>
  );

  const canSwipe = Platform.OS !== 'web' && !selectable && Boolean(onEdit || onDelete);

  const wrapped = canSwipe ? (
    <ReanimatedSwipeable
      ref={swipeableRef}
      friction={2}
      rightThreshold={38}
      overshootRight={false}
      renderRightActions={() => (
        <View style={styles.swipeActions}>
          {onEdit ? (
            <Pressable
              onPress={() => {
                swipeableRef.current?.close();
                haptics.light();
                onEdit();
              }}
              accessibilityRole="button"
              accessibilityLabel="Edit"
              style={[styles.swipeBtn, { backgroundColor: colors.surfaceElevated }]}
            >
              <Pencil size={17} color={colors.textPrimary} strokeWidth={2} />
              <Text style={[styles.swipeLabel, { color: colors.textPrimary }]}>Edit</Text>
            </Pressable>
          ) : null}
          {onDelete ? (
            <Pressable
              onPress={() => {
                swipeableRef.current?.close();
                haptics.warning();
                onDelete();
              }}
              accessibilityRole="button"
              accessibilityLabel="Delete"
              style={[styles.swipeBtn, { backgroundColor: colors.expense }]}
            >
              <Trash2 size={17} color="#FFFFFF" strokeWidth={2} />
              <Text style={[styles.swipeLabel, { color: '#FFFFFF' }]}>Delete</Text>
            </Pressable>
          ) : null}
        </View>
      )}
    >
      {rowContent}
    </ReanimatedSwipeable>
  ) : (
    rowContent
  );

  return (
    <View>
      {wrapped}
      {showDivider ? (
        <View
          style={[
            styles.divider,
            { backgroundColor: colors.hairline },
          ]}
        />
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: SPACING.md,
    gap: SPACING.sm,
    minHeight: 62,
  },
  specialIcon: {
    width: 40,
    height: 40,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 8,
  },
  center: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  right: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    marginLeft: 4,
  },
  convertedText: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  swipeActions: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  swipeBtn: {
    width: 72,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  swipeLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  webActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginLeft: 6,
  },
  webActionBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 68,
  },
});
