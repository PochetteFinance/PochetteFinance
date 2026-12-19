import React from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/components/Typography';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';

export function BentoTile({
  title,
  action,
  style,
  children,
}: {
  title?: React.ReactNode;
  action?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.tile,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
        style,
      ]}
    >
      {title || action ? (
        <View style={styles.header}>
          {typeof title === 'string' ? (
            <Text style={[TYPOGRAPHY.callout, { color: colors.textSecondary, fontWeight: '600' }]}>
              {title}
            </Text>
          ) : (
            <View>{title}</View>
          )}
          {action ? <View>{action}</View> : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function BentoPills<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (next: T) => void;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.pillTrack,
        {
          backgroundColor: colors.surfaceSubtle,
          borderColor: colors.border,
        },
      ]}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            onPress={() => {
              haptics.selection();
              onChange(opt.value);
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            style={[
              styles.pillItem,
              active && { backgroundColor: colors.textPrimary },
            ]}
          >
            <Text
              style={[
                TYPOGRAPHY.caption,
                {
                  color: active ? colors.background : colors.textSecondary,
                  fontWeight: active ? '700' : '500',
                  fontSize: 11,
                },
              ]}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    borderRadius: 24,
    borderWidth: 1,
    padding: SPACING.md + 2,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    marginBottom: SPACING.sm + 4,
  },
  pillTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADII.pill,
    borderWidth: 1,
    padding: 2,
  },
  pillItem: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
});
