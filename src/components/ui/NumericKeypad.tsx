import React from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/components/Typography';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { Delete } from 'lucide-react-native';
import { useTheme, getElevation, MOTION, RADII, SPACING, TYPOGRAPHY } from '@/theme';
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
  /** Tighter vertical sizing for short landscape viewports */
  compact?: boolean;
  /** Taller, elevated tactile keycaps for desktop/laptop side-by-side panels */
  spacious?: boolean;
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
  isUtility = false,
  compact = false,
  spacious = false,
  onPress,
  onLongPress,
}: {
  label: string;
  isBackspace?: boolean;
  isUtility?: boolean;
  compact?: boolean;
  spacious?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const { colors, isDark, reducedMotion } = useTheme();
  const scale = useSharedValue(1);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const getKeyBg = (pressed: boolean, hovered: boolean) => {
    if (!spacious) {
      return pressed
        ? colors.surfacePressed
        : hovered
          ? (isDark ? '#1E1E24' : '#F3F4F6')
          : colors.surfaceSubtle;
    }
    if (pressed) return isDark ? '#2B2B32' : '#E4E4E9';
    if (isUtility) {
      if (hovered) return isDark ? '#1F1F26' : '#E7E7EC';
      return isDark ? '#141418' : '#EFEFF2';
    }
    if (hovered) return isDark ? '#23232A' : '#F5F6F8';
    return isDark ? '#1A1A1F' : '#FFFFFF';
  };

  const getKeyBorder = (hovered: boolean) => {
    if (!spacious) return hovered ? colors.borderStrong : colors.border;
    if (hovered) return isDark ? 'rgba(255, 255, 255, 0.20)' : 'rgba(9, 9, 11, 0.18)';
    return isDark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(9, 9, 11, 0.10)';
  };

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
            scale.set(withSpring(0.94, MOTION.springSnappy));
          }
        }}
        onPressOut={() => {
          if (!reducedMotion) {
            scale.set(withSpring(1, MOTION.springSnappy));
          }
        }}
        accessibilityRole="button"
        accessibilityLabel={isBackspace ? 'Backspace' : label}
        style={({ pressed, hovered }) => [
          styles.keyButton,
          compact && styles.keyButtonCompact,
          spacious && styles.keyButtonSpacious,
          spacious && !isUtility && getElevation(1, isDark),
          {
            backgroundColor: getKeyBg(pressed, hovered),
            borderColor: getKeyBorder(hovered),
          },
        ]}
      >
        {isBackspace ? (
          <Delete
            size={compact ? 20 : 21}
            color={spacious ? colors.textSecondary : colors.textPrimary}
            strokeWidth={1.9}
          />
        ) : (
          <Text
            style={[
              styles.keyText,
              compact && styles.keyTextCompact,
              spacious && styles.keyTextSpacious,
              { color: colors.textPrimary },
            ]}
          >
            {label}
          </Text>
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
  compact = false,
  spacious = false,
  style,
}: NumericKeypadProps) {
  const { colors, isDark } = useTheme();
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
    <View style={[styles.container, spacious && styles.containerSpacious, style]}>
      {showQuickChips ? (
        <View style={[styles.chipRow, compact && styles.rowCompact, spacious && styles.rowSpacious]}>
          {chips.map((chip) => (
            <Pressable
              key={chip.label}
              onPress={() => handleQuickAdd(chip.addMajor)}
              accessibilityRole="button"
              accessibilityLabel={`Add ${chip.label}`}
              style={({ pressed, hovered }) => [
                styles.chip,
                compact && styles.chipCompact,
                spacious && styles.chipSpacious,
                {
                  backgroundColor: pressed
                    ? (isDark ? '#2B2B32' : '#E4E4E9')
                    : hovered
                      ? (isDark ? '#23232A' : '#F2F3F5')
                      : spacious
                        ? (isDark ? '#17171C' : '#FFFFFF')
                        : colors.surfaceSubtle,
                  borderColor: hovered
                    ? (isDark ? 'rgba(255, 255, 255, 0.20)' : 'rgba(9, 9, 11, 0.18)')
                    : spacious
                      ? (isDark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(9, 9, 11, 0.10)')
                      : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  { color: colors.textSecondary, fontVariant: ['tabular-nums'], fontWeight: '600' },
                ]}
                numberOfLines={1}
              >
                {chip.label}
              </Text>
            </Pressable>
          ))}
          {spacious && value.length > 0 ? (
            <Pressable
              onPress={() => {
                haptics.selection();
                handleClear();
              }}
              accessibilityRole="button"
              accessibilityLabel="Clear amount"
              style={({ pressed, hovered }) => [
                styles.clearChip,
                {
                  backgroundColor: pressed || hovered
                    ? colors.expenseSoft
                    : isDark
                      ? '#17171C'
                      : '#FFFFFF',
                  borderColor: hovered
                    ? colors.expense
                    : isDark
                      ? 'rgba(255, 255, 255, 0.10)'
                      : 'rgba(9, 9, 11, 0.10)',
                },
              ]}
            >
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  { color: colors.expense, fontWeight: '600' },
                ]}
                numberOfLines={1}
              >
                Clear
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <View style={[styles.grid, compact && styles.gridCompact, spacious && styles.gridSpacious]}>
        {rows.map((row, rowIdx) => (
          <View key={rowIdx} style={[styles.row, compact && styles.rowCompact, spacious && styles.rowSpacious]}>
            {row.map((token) =>
              token === 'BACKSPACE' ? (
                <KeypadButton
                  key={token}
                  label="Backspace"
                  isBackspace
                  isUtility
                  compact={compact}
                  spacious={spacious}
                  onPress={handleBackspace}
                  onLongPress={handleClear}
                />
              ) : (
                <KeypadButton
                  key={token}
                  label={token}
                  isUtility={token === '.' || token === '00'}
                  compact={compact}
                  spacious={spacious}
                  onPress={() => handleDigit(token)}
                />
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
  containerSpacious: {
    gap: 10,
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
  chipCompact: {
    minHeight: 30,
  },
  chipSpacious: {
    minHeight: 36,
    borderWidth: 1,
    borderRadius: RADII.md,
  },
  clearChip: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: {
    gap: 8,
  },
  gridCompact: {
    gap: 6,
  },
  gridSpacious: {
    gap: 10,
  },
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  rowCompact: {
    gap: 6,
  },
  rowSpacious: {
    gap: 10,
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
  keyButtonCompact: {
    height: 44,
  },
  keyButtonSpacious: {
    height: 56,
    borderRadius: RADII.lg,
    borderWidth: 1,
  },
  keyText: {
    fontSize: 22,
    lineHeight: 26,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  keyTextCompact: {
    fontSize: 20,
    lineHeight: 24,
  },
  keyTextSpacious: {
    fontSize: 22,
    lineHeight: 26,
    fontWeight: '600',
  },
});
