import React, { useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/Typography';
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
import { getTransactionBaseAmountMinor } from '@/services/analytics/engine';
import { formatTime } from '@/utils/date';
import { haptics } from '@/utils/haptics';
import {
  lockWebTabSwipe,
  unlockWebTabSwipe,
  useTabSwipeGesture,
} from './NativeTabSwipeWrapper';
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
  const tabSwipeGesture = useTabSwipeGesture();
  const swipeableRef = useRef<SwipeableMethods>(null);
  const [isSwipeOpen, setIsSwipeOpen] = useState(false);
  const [rowHovered, setRowHovered] = useState(false);
  const [rowPressed, setRowPressed] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressPressUntilRef = useRef(0);
  const isSwipingRef = useRef(false);
  const hasTabLockRef = useRef(false);

  const acquireTabLock = () => {
    if (hasTabLockRef.current) return;
    hasTabLockRef.current = true;
    lockWebTabSwipe();
  };

  const releaseTabLock = () => {
    if (!hasTabLockRef.current) return;
    hasTabLockRef.current = false;
    unlockWebTabSwipe();
  };

  React.useEffect(() => {
    return () => {
      if (hasTabLockRef.current) {
        hasTabLockRef.current = false;
        unlockWebTabSwipe();
      }
    };
  }, []);

  const markSwipeActivity = (active: boolean) => {
    isSwipingRef.current = active;
    suppressPressUntilRef.current = Date.now() + (active ? 600 : 380);
  };

  const handleRowPress = () => {
    if (isSwipingRef.current || Date.now() < suppressPressUntilRef.current) {
      return;
    }
    if (isSwipeOpen) {
      swipeableRef.current?.close();
      return;
    }
    haptics.selection();
    onPress?.();
  };

  const handleRowLongPress = () => {
    if (isSwipingRef.current || Date.now() < suppressPressUntilRef.current || isSwipeOpen) {
      return;
    }
    haptics.medium();
    onLongPress?.();
  };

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
        ? signedMinor > 0
          ? colors.income
          : signedMinor < 0
            ? colors.expense
            : colors.textSecondary
        : colors.expense;

  const formattedAmount = formatMoney(signedMinor, transaction.currencyCode, {
    showSign: isIncome || isAdjustment,
    masked,
  });

  const isForeign =
    transaction.currencyCode.toUpperCase() !== baseCurrency.toUpperCase();

  const baseConvertedMinor = isForeign
    ? getTransactionBaseAmountMinor(transaction, baseCurrency)
    : null;

  const convertedLabel = isForeign
    ? baseConvertedMinor !== null
      ? `≈ ${formatMoney(
          transaction.type === 'expense'
            ? -baseConvertedMinor
            : transaction.type === 'adjustment'
              ? (transaction.adjustmentSign ?? 1) * baseConvertedMinor
              : baseConvertedMinor,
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
  if (subtitleParts.length < 2) subtitleParts.push(formatTime(transaction.occurredAt));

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
        <View style={[styles.specialIcon, { backgroundColor: colors.accentSoft }]}>
          <ArrowLeftRight size={18} color={colors.accent} strokeWidth={2} />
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
        color={isIncome ? colors.accent : colors.textSecondary}
        backgroundColor={isIncome ? colors.accentSoft : colors.hairline}
      />
    );
  };

  const showWebActions = Platform.OS === 'web' && !selectable && Boolean(onEdit || onDelete);

  const centerContent = (
    <>
      <View style={styles.titleRow}>
        <Text
          style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, flexShrink: 1, fontWeight: '600' }]}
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
        {subtitleParts.join(', ')}
      </Text>
    </>
  );

  const rightContent = (
    <>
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
                baseConvertedMinor === null
                  ? colors.warning
                  : colors.textTertiary,
            },
          ]}
          numberOfLines={1}
        >
          {convertedLabel}
        </Text>
      ) : null}
    </>
  );

  const rowContent = showWebActions ? (
    <View
      onPointerEnter={() => setRowHovered(true)}
      onPointerLeave={() => setRowHovered(false)}
      style={[
        styles.row,
        {
          backgroundColor: selected
            ? colors.accentSoft
            : rowPressed
              ? colors.surfacePressed
              : rowHovered
                ? colors.surfaceSubtle
                : colors.surface,
        },
      ]}
    >
      <Pressable
        onPress={() => {
          haptics.selection();
          onPress?.();
        }}
        onLongPress={() => {
          haptics.medium();
          onLongPress?.();
        }}
        onPressIn={() => setRowPressed(true)}
        onPressOut={() => setRowPressed(false)}
        accessibilityRole="button"
        accessibilityLabel={`${primaryTitle}, ${formattedAmount}`}
        style={StyleSheet.absoluteFill}
      />

      <View pointerEvents="none" aria-hidden>
        {renderLeading()}
      </View>

      <View pointerEvents="none" aria-hidden style={styles.center}>
        {centerContent}
      </View>

      {rowHovered ? (
        <View style={styles.webActions}>
          {onEdit ? (
            <Pressable
              onPress={() => {
                haptics.light();
                onEdit();
              }}
              accessibilityRole="button"
              accessibilityLabel="Edit transaction"
              style={({ hovered: btnHovered }) => [
                styles.webActionBtn,
                {
                  backgroundColor: btnHovered ? colors.surfacePressed : colors.surfaceElevated,
                  borderColor: colors.border,
                },
              ]}
            >
              <Pencil size={14} color={colors.textSecondary} strokeWidth={2} />
            </Pressable>
          ) : null}
          {onDelete ? (
            <Pressable
              onPress={() => {
                haptics.warning();
                onDelete();
              }}
              accessibilityRole="button"
              accessibilityLabel="Delete transaction"
              style={({ hovered: btnHovered }) => [
                styles.webActionBtn,
                {
                  backgroundColor: btnHovered ? colors.expenseSoft : colors.surfaceElevated,
                  borderColor: btnHovered ? colors.expense : colors.border,
                },
              ]}
            >
              <Trash2 size={14} color={colors.expense} strokeWidth={2} />
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <View pointerEvents="none" aria-hidden style={styles.right}>
        {rightContent}
      </View>
    </View>
  ) : (
    <Pressable
      onTouchStart={(e) => {
        const touch = e.nativeEvent;
        touchStartRef.current = { x: touch.pageX, y: touch.pageY };
      }}
      onTouchMove={(e) => {
        const start = touchStartRef.current;
        if (!start) return;
        const dx = Math.abs(e.nativeEvent.pageX - start.x);
        const dy = Math.abs(e.nativeEvent.pageY - start.y);
        if (dx > 8 || dy > 10) {
          suppressPressUntilRef.current = Date.now() + 450;
        }
      }}
      onTouchEnd={() => {
        touchStartRef.current = null;
        releaseTabLock();
      }}
      onTouchCancel={() => {
        touchStartRef.current = null;
        suppressPressUntilRef.current = Date.now() + 350;
        releaseTabLock();
      }}
      onPress={handleRowPress}
      onLongPress={handleRowLongPress}
      accessibilityRole="button"
      accessibilityLabel={`${primaryTitle}, ${formattedAmount}`}
      style={({ pressed, hovered }) => [
        styles.row,
        {
          backgroundColor: selected
            ? colors.accentSoft
            : pressed
              ? colors.surfacePressed
              : hovered && Platform.OS === 'web'
                ? colors.surfaceSubtle
                : colors.surface,
        },
      ]}
    >
      {renderLeading()}
      <View style={styles.center}>{centerContent}</View>
      <View style={styles.right}>{rightContent}</View>
    </Pressable>
  );

  const canSwipe = Platform.OS !== 'web' && !selectable && Boolean(onEdit || onDelete);

  const wrapped = canSwipe ? (
    <ReanimatedSwipeable
      ref={swipeableRef}
      friction={2}
      rightThreshold={36}
      overshootRight={false}
      dragOffsetFromRight={-6}
      dragOffsetFromLeft={isSwipeOpen ? 6 : 10000}
      block={tabSwipeGesture ? (tabSwipeGesture as never) : undefined}
      onSwipeableOpenStartDrag={() => {
        markSwipeActivity(true);
        acquireTabLock();
      }}
      onSwipeableCloseStartDrag={() => {
        markSwipeActivity(true);
        acquireTabLock();
      }}
      onSwipeableWillOpen={() => {
        markSwipeActivity(true);
      }}
      onSwipeableWillClose={() => {
        markSwipeActivity(true);
      }}
      onSwipeableOpen={() => {
        setIsSwipeOpen(true);
        markSwipeActivity(false);
        releaseTabLock();
      }}
      onSwipeableClose={() => {
        setIsSwipeOpen(false);
        markSwipeActivity(false);
        releaseTabLock();
      }}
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
    paddingVertical: 14,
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
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 68,
  },
  webActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginRight: 6,
    zIndex: 1,
  },
  webActionBtn: {
    width: 30,
    height: 30,
    borderRadius: RADII.xs,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
