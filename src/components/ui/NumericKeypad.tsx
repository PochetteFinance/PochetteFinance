import React from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/components/Typography';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { Delete } from 'lucide-react-native';
import { useTheme, MOTION, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { getCurrencyInfo } from '@/utils/currencies';
import { haptics } from '@/utils/haptics';

export interface QuickAmountChip {
  label: string;
  /** Major units to add (e.g., 5 for +$5, 100000 for +100,000 LBP) */
  addMajor: number;
}

export interface NumericKeypadProps {
  value: string;
  currencyCode: string;
  onChange: (nextValue: string) => void;
  showQuickChips?: boolean;
  quickChips?: readonly QuickAmountChip[];
  style?: StyleProp<ViewStyle>;
}

function getDefaultQuickChips(currencyCode: string): readonly QuickAmountChip[] {
  const code = currencyCode.toUpperCase();
  if (code === 'LBP') {
    return [
      { label: '+100K', addMajor: 100_000 },
      { label: '+500K', addMajor: 500_000 },
      { label: '+1M', addMajor: 1_000_000 },
      { label: '+5M', addMajor: 5_000_000 },
    ];
  }
  if (code === 'JPY') {
    return [
      { label: '+¥500', addMajor: 500 },
      { label: '+¥1K', addMajor: 1_000 },
      { label: '+¥5K', addMajor: 5_000 },
      { label: '+¥10K', addMajor: 10_000 },
    ];
  }
  const sym = getCurrencyInfo(code).symbol;
  const prefix = getCurrencyInfo(code).symbolPosition === 'prefix';
  const fmt = (n: number) => (prefix ? `+${sym}${n}` : `+${n} ${sym}`);
  return [
    { label: fmt(5), addMajor: 5 },
    { label: fmt(20), addMajor: 20 },
    { label: fmt(50), addMajor: 50 },
    { label: fmt(100), addMajor: 100 },
  ];
}

function KeypadButton({
  label,
  isBackspace = false,
  onPress,
  onLongPress,
}: {
  label: string;
  isBackspace?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const { colors, reducedMotion } = useTheme();
  const scale = useSharedValue(1);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View style={[styles.keyWrap, animStyle]}>
      <Pressable
        onPress={() => {
          haptics.light();
          onPress();
        }}
        onLongPress={() => {
          if (onLongPress) {
            haptics.medium();
            onLongPress();
          }
        }}
        onPressIn={() => {
          if (!reducedMotion) {
            scale.set(withSpring(0.92, MOTION.springSnappy));
          }
        }}
        onPressOut={() => {
          if (!reducedMotion) {
            scale.set(withSpring(1, MOTION.springSnappy));
          }
        }}
        accessibilityRole="button"
        accessibilityLabel={isBackspace ? 'Backspace' : label}
        style={({ pressed }) => [
          styles.keyButton,
          {
            backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
            borderColor: colors.border,
          },
        ]}
      >
        {isBackspace ? (
          <Delete size={22} color={colors.textPrimary} strokeWidth={1.9} />
        ) : (
          <Text style={[styles.keyText, { color: colors.textPrimary }]}>{label}</Text>
        )}
      </Pressable>
    </Animated.View>
  );
}

export function NumericKeypad({
  value,
  currencyCode,
  onChange,
  showQuickChips = true,
  quickChips,
  style,
}: NumericKeypadProps) {
  const { colors } = useTheme();
  const info = getCurrencyInfo(currencyCode);
  const zeroDecimal = info.minorUnitDigits === 0;
  const maxDecimals = info.minorUnitDigits;
  const chips = quickChips ?? getDefaultQuickChips(currencyCode);

  const handleDigit = (token: string) => {
    if (token === '.') {
      if (zeroDecimal) return;
      if (value.includes('.')) return;
      onChange(value === '' ? '0.' : `${value}.`);
      return;
    }

    if (token === '00') {
      if (value === '' || value === '0') return;
      if (value.length >= 12) return;
      onChange(`${value}00`);
      return;
    }

    // Prevent excessive length
    const dotIndex = value.indexOf('.');
    if (dotIndex !== -1) {
      const decLen = value.length - dotIndex - 1;
      if (decLen >= maxDecimals) return;
    } else if (value.replace(/^0+/, '').length >= 11) {
      return;
    }

    if (value === '0') {
      onChange(token === '0' ? '0' : token);
      return;
    }
    onChange(`${value}${token}`);
  };

  const handleBackspace = () => {
    if (!value) return;
    onChange(value.slice(0, -1));
  };

  const handleClear = () => {
    onChange('');
  };

  const handleQuickAdd = (addMajor: number) => {
    haptics.selection();
    const current = Number.parseFloat(value || '0');
    const safeCurrent = Number.isFinite(current) ? current : 0;
    const next = safeCurrent + addMajor;
    if (zeroDecimal) {
      onChange(String(Math.round(next)));
    } else {
      const fixed = Number(next.toFixed(maxDecimals));
      onChange(String(fixed));
    }
  };

  const rows: readonly (readonly string[])[] = [
    ['1', '2', '3'],
    ['4', '5', '6'],
    ['7', '8', '9'],
    [zeroDecimal ? '00' : '.', '0', 'BACKSPACE'],
  ];

  return (
    <View style={[styles.container, style]}>
      {showQuickChips ? (
        <View style={styles.chipRow}>
          {chips.map((chip) => (
            <Pressable
              key={chip.label}
              onPress={() => handleQuickAdd(chip.addMajor)}
              accessibilityRole="button"
              accessibilityLabel={`Add ${chip.label}`}
              style={({ pressed }) => [
                styles.chip,
                {
                  backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  { color: colors.textSecondary, fontVariant: ['tabular-nums'] },
                ]}
                numberOfLines={1}
              >
                {chip.label}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={styles.grid}>
        {rows.map((row, rowIdx) => (
          <View key={rowIdx} style={styles.row}>
            {row.map((token) =>
              token === 'BACKSPACE' ? (
                <KeypadButton
                  key={token}
                  label="Backspace"
                  isBackspace
                  onPress={handleBackspace}
                  onLongPress={handleClear}
                />
              ) : (
                <KeypadButton key={token} label={token} onPress={() => handleDigit(token)} />
              ),
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SPACING.xs,
  },
  chipRow: {
    flexDirection: 'row',
    gap: 8,
  },
  chip: {
    flex: 1,
    minHeight: 34,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  grid: {
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  keyWrap: {
    flex: 1,
  },
  keyButton: {
    height: 50,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyText: {
    fontSize: 22,
    lineHeight: 26,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
});
