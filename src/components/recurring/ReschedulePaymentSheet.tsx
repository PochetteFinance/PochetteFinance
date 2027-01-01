import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/Typography';
import { BottomSheet, Button, CalendarDateField } from '@/components/ui';
import { useFinanceStore } from '@/store/useFinanceStore';
import { SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import type { RecurringRule } from '@/types/domain';
import { haptics } from '@/utils/haptics';

export interface ReschedulePaymentSheetProps {
  target: { rule: RecurringRule; dueDate: string } | null;
  onClose: () => void;
}

export const ReschedulePaymentSheet = React.memo(function ReschedulePaymentSheet({
  target,
  onClose,
}: ReschedulePaymentSheetProps) {
  const { colors } = useTheme();
  const rescheduleRecurringOccurrence = useFinanceStore((s) => s.rescheduleRecurringOccurrence);

  const [hasOpenedOnce, setHasOpenedOnce] = useState(target !== null);
  if (target !== null && !hasOpenedOnce) {
    setHasOpenedOnce(true);
  }

  const [newDueDate, setNewDueDate] = useState(target?.dueDate ?? '');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (target) {
      setNewDueDate(target.dueDate);
      setError(null);
      setSubmitting(false);
    }
  }, [target]);

  if (!hasOpenedOnce) return null;

  const handleSubmit = async () => {
    if (!target) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newDueDate.trim())) {
      setError('Enter a valid date in YYYY-MM-DD format.');
      return;
    }
    setSubmitting(true);
    try {
      await rescheduleRecurringOccurrence(target.rule.id, target.dueDate, newDueDate.trim());
      haptics.success();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BottomSheet
      visible={target !== null}
      onClose={onClose}
      title="Reschedule Payment"
      subtitle={target ? `Current due date: ${target.dueDate}` : undefined}
      footer={
        <Button
          title="Update Due Date"
          onPress={handleSubmit}
          loading={submitting}
          fullWidth
        />
      }
    >
      <View style={styles.sheetFields}>
        <CalendarDateField
          label="New Due Date"
          value={newDueDate}
          onChange={(d) => {
            setNewDueDate(d);
            if (error) setError(null);
          }}
          maxToday={false}
          showShortcuts={false}
          defaultOpen
        />
        {error ? (
          <Text style={[TYPOGRAPHY.caption, { color: colors.expense }]}>{error}</Text>
        ) : null}
      </View>
    </BottomSheet>
  );
});

const styles = StyleSheet.create({
  sheetFields: { gap: SPACING.md, paddingBottom: SPACING.sm },
});
